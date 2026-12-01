// The mock RGS: Stake Engine's wallet API (docs/rgs_docs/RGS.md in the Math SDK), so the client can be written against
// the real thing. A session ID is the session token from POST /api/session; money is an integer with 6 decimals
// (1_000_000 = 1.00); a bet mode is a colour. Errors are `{ error: "ERR_*", message }`.
//
// Outcomes come from the Math SDK's books (books.ts): a bet picks one by weight and pays its payoutMultiplier. The odds
// live in math/games/dice_magic, not here. Shapes follow Stake's published docs (docs/STAKE-LAUNCH-TEMP-PLAN.md §1):
// `payoutMultiplier` is the decimal multiplier, every call before /wallet/authenticate is ERR_VAL, and bad requests of
// any kind (unknown session, amount outside the bet levels, a round already active) are ERR_VAL.

import { createHash, randomUUID } from "node:crypto";

import { type Book, findBook, getBook, pickBook } from "../books.ts";
import { config } from "../config.ts";
import { getForcedOutcome, getSimulation, onDebugReset } from "../debug-state.ts";
import { HttpError, route } from "../http.ts";
import { toCents } from "../money.ts";
import { adjustBalance, getSession, type Session } from "../sessions.ts";
import { type Colour, COLOURS } from "../sim/config.ts";

const MICRO_PER_CENT = 10_000;
const STEP_BET = MICRO_PER_CENT;
const MIN_BET = toCents(config.minBet) * MICRO_PER_CENT;
const MAX_BET = toCents(config.maxBet) * MICRO_PER_CENT;
const BET_LEVELS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 500]
	.map(v => v * 1_000_000)
	.filter(v => v >= MIN_BET && v <= MAX_BET);

const rgsError = (status: number, code: string, message: string) => {
	const err = new HttpError(status, code, message);
	err.body = { error: code, message };
	return err;
};

interface ActiveRound {
	betID: string;
	mode: Colour;
	/** Micro-units staked. */
	amount: number;
	/** Integer, 100 = 1.0x — the unit a book stores. */
	multiplier: number;
	state: unknown[];
	event?: string;
}

/** One unfinished round per player; a won round stays here until /wallet/end-round pays it. */
const active = new Map<string, ActiveRound>();

/** Which books the debug forced outcome allows for a bet on `colour`, or undefined when nothing is forced. */
function forcedAccept(colour: Colour): ((book: Book) => boolean) | undefined {
	const { winner, bonus } = getForcedOutcome();
	if (!winner && !bonus) return undefined;
	return book => {
		const round = book.events.find(e => e.type === "diceRound") as
			{ winners?: string[]; bonus?: string | null } | undefined;
		const winners = round?.winners ?? [];
		if (winner && !(winners.length === 1 && winners[0] === winner)) return false;
		// The book's bonus is the bettor's own die's if they won, else the winner's. On its own a forced bonus is the
		// bettor's, so they must have won it; with a winner forced, that colour is the one that earned it.
		return !bonus || (round?.bonus === bonus && (!!winner || winners.includes(colour)));
	};
}

/** Picks the book for a bet on `colour`: by weight, or, under a debug forced outcome, one that fits it. */
function pickRound(colour: Colour) {
	const accept = forcedAccept(colour);
	try {
		const book = accept ? findBook(config.dataDir, colour, accept) : pickBook(config.dataDir, colour);
		if (!book) {
			throw rgsError(500, "ERR_GEN", `No ${colour} book fits the forced outcome ${JSON.stringify(getForcedOutcome())}`);
		}
		return { multiplier: book.payoutMultiplier, state: book.events };
	} catch (err) {
		if (err instanceof HttpError) throw err;
		throw rgsError(500, "ERR_GEN", `Math files are not available: ${err instanceof Error ? err.message : err}`);
	}
}

/** Sessions that have called /wallet/authenticate: the RGS refuses every other call until then. */
const authenticated = new WeakSet<Session>();

function sessionOf(body: unknown, { authenticating = false } = {}): Session {
	const id = (body as { sessionID?: unknown } | undefined)?.sessionID;
	const session = typeof id === "string" ? getSession(id) : undefined;
	if (!session) throw rgsError(400, "ERR_VAL", "invalid session");
	if (authenticating) authenticated.add(session);
	else if (!authenticated.has(session)) throw rgsError(400, "ERR_VAL", "session not authenticated");
	return session;
}

const balanceOf = (s: Session) => ({ amount: toCents(s.balance) * MICRO_PER_CENT, currency: s.currency });

function roundView(r: ActiveRound, isActive: boolean) {
	return {
		betID: r.betID,
		mode: r.mode,
		amount: r.amount,
		payoutMultiplier: r.multiplier / 100,
		payout: Math.round((r.amount * r.multiplier) / 100),
		active: isActive,
		state: r.state,
		...(r.event === undefined ? {} : { event: r.event })
	};
}

/** Credits a round's payout and closes it. Only ever called on a round still in `active`, so it cannot pay twice. */
function close(session: Session, r: ActiveRound) {
	active.delete(session.playerId);
	adjustBalance(session, Math.round((r.amount * r.multiplier) / 100 / MICRO_PER_CENT));
}

route("POST", "/wallet/authenticate", ctx => {
	const session = sessionOf(ctx.body, { authenticating: true });
	const round = active.get(session.playerId);
	return {
		balance: balanceOf(session),
		config: {
			minBet: MIN_BET,
			maxBet: MAX_BET,
			stepBet: STEP_BET,
			defaultBetLevel: BET_LEVELS.includes(1_000_000) ? 1_000_000 : BET_LEVELS[0],
			betLevels: BET_LEVELS,
			gameModes: COLOURS.map(mode => ({ mode, costMultiplier: 1, maxBet: MAX_BET })),
			user: { id: createHash("sha256").update(session.playerId).digest("hex").slice(0, 16) },
			jurisdiction: {
				socialCasino: false,
				disabledFullscreen: false,
				disabledTurbo: false,
				disabledSuperTurbo: false,
				disabledAutoplay: false,
				disabledSlamstop: false,
				disabledSpacebar: false,
				disabledBuyFeature: false,
				displayNetPosition: false,
				displayRTP: false,
				displaySessionTimer: false,
				minimumRoundDuration: 0
			}
		},
		// Only present while a round is unfinished.
		...(round ? { round: roundView(round, true) } : {})
	};
});

route("POST", "/wallet/balance", ctx => ({ balance: balanceOf(sessionOf(ctx.body)) }));

route("POST", "/wallet/play", ctx => {
	const session = sessionOf(ctx.body);
	const forced = getSimulation().playError;
	if (forced === "PAUSED") {
		ctx.res.writeHead(423).end(); // new bets paused (maintenance): no ERR_* body
		return;
	}
	if (forced === "ERR_ACT") throw rgsError(429, "ERR_ACT", "slow down, try again shortly");
	if (forced === "ERR_GLE") throw rgsError(400, "ERR_GLE", "gambling limits exceeded");
	const { amount: rawAmount, mode: rawMode } = ctx.body as { amount?: unknown; mode?: unknown };
	const mode = String(rawMode ?? "").toLowerCase() as Colour;
	if (!COLOURS.includes(mode)) throw rgsError(400, "ERR_VAL", `mode must be one of: ${COLOURS.join(", ")}`);
	// The docs show the amount as a number in one place and a string in another.
	const amount = typeof rawAmount === "string" && /^\d+$/.test(rawAmount) ? Number(rawAmount) : rawAmount;
	if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount <= 0 || amount % STEP_BET !== 0) {
		throw rgsError(400, "ERR_VAL", `amount must be a positive integer multiple of ${STEP_BET}`);
	}
	if (amount < MIN_BET || amount > MAX_BET) {
		throw rgsError(400, "ERR_VAL", "invalid amount");
	}
	if (active.has(session.playerId)) throw rgsError(400, "ERR_VAL", "A round is already in progress");
	if (amount / MICRO_PER_CENT > toCents(session.balance)) throw rgsError(400, "ERR_IPB", "Insufficient balance");

	// Pick before debiting: a round that cannot be dealt (no math files, a forced outcome nothing fits) must not cost a stake.
	const { multiplier, state } = pickRound(mode);
	adjustBalance(session, -(amount / MICRO_PER_CENT));
	const round: ActiveRound = { betID: randomUUID(), mode, amount, multiplier, state };
	active.set(session.playerId, round);
	// A lost round pays nothing, so it closes itself; a paying one waits for /wallet/end-round.
	if (multiplier === 0) close(session, round);
	return { balance: balanceOf(session), round: roundView(round, multiplier > 0) };
});

route("POST", "/wallet/end-round", ctx => {
	const session = sessionOf(ctx.body);
	const round = active.get(session.playerId);
	if (!round) throw rgsError(400, "ERR_VAL", "No round in progress");
	close(session, round);
	return { balance: balanceOf(session) };
});

route("POST", "/bet/event", ctx => {
	const session = sessionOf(ctx.body);
	const event = (ctx.body as { event?: unknown }).event;
	const round = active.get(session.playerId);
	if (!round) throw rgsError(400, "ERR_VAL", "No round in progress");
	if (typeof event !== "string") throw rgsError(400, "ERR_VAL", "event must be a string");
	round.event = event;
	return { event };
});

// Bet replay (Stake's approval guideline "Game replay"): one finished round by its simulation id, with no session so a
// replay link can be shared. `game` and `version` are accepted as given - this mock hosts a single game. An unknown
// mode or event is a plain 404 with no body, as the real RGS answers.
route("GET", "/bet/replay/:game/:version/:mode/:event", ctx => {
	const { mode, event } = ctx.params;
	const found =
		COLOURS.includes(mode as Colour) && /^\d+$/.test(event) ? getBook(config.dataDir, mode, Number(event)) : null;
	if (!found) {
		ctx.res.writeHead(404).end();
		return;
	}
	return { payoutMultiplier: found.book.payoutMultiplier / 100, costMultiplier: found.cost, state: found.book.events };
});

/** Test/debug hook: forget every unfinished round (reset-session wipes the sessions they belong to). */
export function clearActiveRounds(): void {
	active.clear();
}

onDebugReset(clearActiveRounds);
