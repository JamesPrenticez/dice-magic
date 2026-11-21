// The shared round engine (BUILD-PLAN Phase 3, DICE-MAGIC-SPEC §8): ONE global round that every player bets on and
// watches, driven by a single timer chain:
//
//   betting (10 s) → playing (announce + physics playback) → results → next round's betting
//
// The physics runs synchronously when betting closes (~70 ms), so the spec's "locked / generating / simulating" states
// are instantaneous and collapse into the jump to `playing`. Each round's server seed is committed (hash published) when
// betting opens and revealed at results. Settlement happens once, server-side, whether or not anyone is connected.
// Transport-agnostic: ws.ts and the routes read snapshot()/betFor() and call placeBet().

import { randomUUID } from "node:crypto";

import { getForcedOutcome } from "../debug-state.ts";
import { HttpError } from "../http.ts";
import { fromCents, toCents } from "../money.ts";
import { loadOdds, type Odds, payoutMultiplier, type Scored } from "../odds.ts";
import { generateSeed, hashSeed } from "../rng.ts";
import { type DiceOutcome, type DicePlayback, rollDiceRound } from "../rounds.ts";
import { adjustBalance, type Session } from "../sessions.ts";
import { type Colour, COLOURS } from "../sim/config.ts";

export type Phase = "betting" | "playing" | "results";
export type BetStatus = "open" | "won" | "lost" | "refunded";

export interface Bet {
	id: string;
	colour: Colour;
	stakeCents: number;
	status: BetStatus;
	payoutCents: number;
	session: Session;
}

/** What a player sees of their own bet. Decimal strings, never floats (ARCHITECTURE Rule 6b). */
export interface BetView {
	id: string;
	roundId: string;
	colour: Colour;
	stake: string;
	status: BetStatus;
	/** What the bet pays if its colour wins alone with a plain win (a 20 or the bullseye pays more) — the server's figure, so the client never needs the odds. */
	potentialPayout: string;
	/** Present once the round has settled: 0.00 for a loss, the stake for a refund. */
	payout?: string;
}

/** Public state of the current round. Keys appear only once they may be known — nothing about the outcome exists
 *  during betting. A reconnecting client needs nothing more than this to resume (§8). */
export interface RoundSnapshot {
	roundId: string;
	/** Also the nonce the round was rolled with. */
	number: number;
	phase: Phase;
	/** Server clock at snapshot time (ms) — clients correct for their own clock skew with this. */
	serverTime: number;
	/** When the current phase ends (ms, server clock). */
	deadline: number;
	/** Hash committed before betting opened. */
	serverSeedHash: string;
	clientSeed: string;
	nonce: number;
	order?: Colour[];
	outcome?: DiceOutcome;
	playback?: DicePlayback;
	/** When the dice start moving (ms, server clock): throw k happens at playbackStartsAt + thrownAt[k] seconds. */
	playbackStartsAt?: number;
	/** Revealed at results. */
	serverSeed?: string;
	/** Dev only: a forced winner re-rolled the seed, so this round will not verify against its commitment. */
	forced?: boolean;
}

/** One settled bet in a player's history. */
export interface HistoryEntry extends BetView {
	number: number;
	winners: Colour[];
	completedAt: string;
}

const HISTORY_LIMIT = 50;

export type RoundEvent = { kind: "state" | "settled"; round: RoundSnapshot };
type Roll = (number: number, serverSeed: string) => { outcome: DiceOutcome; playback: DicePlayback };

export interface Timing {
	/** Betting window, ms. */
	betting: number;
	/** Pause after betting closes, before the first die moves — the throwing order is announced here. */
	announce: number;
	/** How long results stay up before the next betting window. */
	results: number;
}

export const TIMING: Timing = { betting: 10_000, announce: 2_000, results: 5_000 };

/** Shared rounds have no per-player client seed; this fixed one is public and the round number is the nonce. */
export const CLIENT_SEED = "dice-magic";

const defaultRoll: Roll = (number, serverSeed) => rollDiceRound(serverSeed, CLIENT_SEED, number);

/** What `stakeCents` pays at `multiplier` (a multiple of the stake, from the SDK's odds) — whole cents, halves round up. */
export const payoutCents = (stakeCents: number, multiplier: number): number => Math.round(stakeCents * multiplier);

/**
 * Settles bets against the round's outcome at the SDK's odds: winners are paid by what their die earned, losers pay
 * nothing, and if every die was eliminated nobody won so every stake is refunded. Idempotent per bet — only `open`
 * bets move, so calling it twice cannot pay twice.
 */
export function settleBets(bets: Bet[], outcome: Scored, odds: Odds): void {
	const { winners } = outcome;
	for (const bet of bets) {
		if (bet.status !== "open") continue;
		const multiplier = payoutMultiplier(odds, bet.colour, outcome);
		bet.status = winners.length === 0 ? "refunded" : multiplier > 0 ? "won" : "lost";
		bet.payoutCents = payoutCents(bet.stakeCents, multiplier);
		if (bet.payoutCents > 0) adjustBalance(bet.session, bet.payoutCents);
	}
}

interface LiveRound {
	id: string;
	number: number;
	phase: Phase;
	deadline: number;
	serverSeed: string;
	serverSeedHash: string;
	forced: boolean;
	outcome?: DiceOutcome;
	playback?: DicePlayback;
	playbackStartsAt?: number;
	bets: Map<string, Bet>; // by playerId
}

export function createRoundLoop(opts: { timing?: Partial<Timing>; roll?: Roll; odds?: Odds } = {}) {
	// Read on each use, so a test can adjust the shared TIMING before starting the singleton loop.
	const timing = () => ({ ...TIMING, ...opts.timing });
	const roll = opts.roll ?? defaultRoll;
	const odds = () => opts.odds ?? loadOdds();
	const listeners = new Set<(e: RoundEvent) => void>();
	let round: LiveRound;
	let number = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	/** Settled rounds, newest first, without the (large) playback — for audit lookups by id. */
	const past: RoundSnapshot[] = [];
	const history = new Map<string, HistoryEntry[]>(); // playerId → newest first

	const emit = (kind: RoundEvent["kind"]) => {
		const event = { kind, round: snapshot() };
		for (const l of listeners) l(event);
	};
	const after = (ms: number, fn: () => void) => {
		timer = setTimeout(fn, ms);
	};

	function snapshot(): RoundSnapshot {
		const r = round;
		const snap: RoundSnapshot = {
			roundId: r.id,
			number: r.number,
			phase: r.phase,
			serverTime: Date.now(),
			deadline: r.deadline,
			serverSeedHash: r.serverSeedHash,
			clientSeed: CLIENT_SEED,
			nonce: r.number
		};
		if (r.outcome && r.playback) {
			snap.order = r.outcome.order;
			snap.outcome = r.outcome;
			snap.playback = r.playback;
			snap.playbackStartsAt = r.playbackStartsAt;
		}
		if (r.phase === "results") snap.serverSeed = r.serverSeed;
		if (r.forced) snap.forced = true;
		return snap;
	}

	function openBetting() {
		const serverSeed = generateSeed();
		number++;
		round = {
			id: randomUUID(),
			number,
			phase: "betting",
			deadline: Date.now() + timing().betting,
			serverSeed,
			serverSeedHash: hashSeed(serverSeed),
			forced: false,
			bets: new Map()
		};
		emit("state");
		after(timing().betting, lock);
	}

	function lock() {
		let rolled = roll(round.number, round.serverSeed);
		// Dev override: re-roll with fresh seeds until the wanted colour wins alone. The outcome stays a genuine physics
		// result but no longer matches the committed seed, so the snapshot says so.
		const want = getForcedOutcome().winner;
		if (want) {
			round.forced = true;
			for (let i = 0; i < 300; i++) {
				if (rolled.outcome.winners.length === 1 && rolled.outcome.winners[0] === want) break;
				round.serverSeed = generateSeed();
				rolled = roll(round.number, round.serverSeed);
			}
		}
		const now = Date.now();
		round.outcome = rolled.outcome;
		round.playback = rolled.playback;
		round.playbackStartsAt = now + timing().announce;
		round.phase = "playing";
		round.deadline = round.playbackStartsAt + Math.ceil(rolled.playback.duration * 1000);
		emit("state");
		after(round.deadline - now, settle);
	}

	function settle() {
		settleBets([...round.bets.values()], round.outcome as DiceOutcome, odds());
		round.phase = "results";
		round.deadline = Date.now() + timing().results;
		const done = snapshot();
		past.unshift({ ...done, playback: undefined });
		past.length = Math.min(past.length, HISTORY_LIMIT);
		for (const [playerId, bet] of round.bets) {
			const entries = history.get(playerId) ?? [];
			entries.unshift({
				...view(bet),
				number: round.number,
				winners: (round.outcome as DiceOutcome).winners,
				completedAt: new Date().toISOString()
			});
			entries.length = Math.min(entries.length, HISTORY_LIMIT);
			history.set(playerId, entries);
		}
		emit("settled");
		after(timing().results, openBetting);
	}

	function view(bet: Bet): BetView {
		const v: BetView = {
			id: bet.id,
			roundId: round.id,
			colour: bet.colour,
			stake: fromCents(bet.stakeCents),
			status: bet.status,
			potentialPayout: fromCents(payoutCents(bet.stakeCents, odds().win.base["1"]))
		};
		if (bet.status !== "open") v.payout = fromCents(bet.payoutCents);
		return v;
	}

	return {
		start: openBetting,
		stop() {
			clearTimeout(timer);
			listeners.clear();
		},
		snapshot,
		subscribe(fn: (e: RoundEvent) => void) {
			listeners.add(fn);
			return () => listeners.delete(fn);
		},
		/** The current round, or a recently settled one by id (its serverSeed is revealed, so it can be verified). */
		getRound(id: string): RoundSnapshot | undefined {
			return round.id === id ? snapshot() : past.find(r => r.roundId === id);
		},
		historyFor(playerId: string): HistoryEntry[] {
			return history.get(playerId) ?? [];
		},
		/** Forgets settled rounds and bet history (debug reset-session). */
		clearHistory() {
			past.length = 0;
			history.clear();
		},
		betFor(playerId: string): BetView | undefined {
			const bet = round.bets.get(playerId);
			return bet && view(bet);
		},
		/**
		 * Places the player's one bet on this round, or replaces it (the old stake is returned and the new one taken in
		 * the same step). Repeating an identical request changes nothing. The caller has validated the stake's limits.
		 */
		placeBet(session: Session, stakeCents: number, colour: string): BetView {
			if (!(COLOURS as readonly string[]).includes(colour)) {
				throw new HttpError(400, "invalid_colour", `colour must be one of: ${COLOURS.join(", ")}`);
			}
			if (round.phase !== "betting" || Date.now() >= round.deadline) {
				throw new HttpError(409, "betting_closed", "Betting is closed for this round");
			}
			const existing = round.bets.get(session.playerId);
			if (stakeCents > toCents(session.balance) + (existing?.stakeCents ?? 0)) {
				throw new HttpError(400, "insufficient_balance", "Stake exceeds available balance");
			}
			if (existing?.colour === colour && existing.stakeCents === stakeCents) return view(existing);
			adjustBalance(session, (existing?.stakeCents ?? 0) - stakeCents);
			const bet: Bet = {
				id: existing?.id ?? randomUUID(),
				colour: colour as Colour,
				stakeCents,
				status: "open",
				payoutCents: 0,
				session
			};
			round.bets.set(session.playerId, bet);
			return view(bet);
		}
	};
}

/** The one live loop the server runs; index.ts starts it. */
export const roundLoop = createRoundLoop();
