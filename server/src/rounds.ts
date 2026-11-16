// In-memory round store (§9, §14, §30). Mirrors sessions.ts's style — a Map,
// wiped on restart, no persistence. Keyed by playerId, not sessionToken:
// POST /api/session/refresh rotates the token, not the player, so an open
// round must survive a refresh instead of getting orphaned. At most one open
// round per player.
//
// These types are the server's hand-mirror of src/types/api.ts's wire shapes
// (no shared package). Only the fields the mock server needs to compute with live here.

import { randomUUID } from "node:crypto";

import { OUTCOMES } from "./constants.ts";
import { getForcedOutcome } from "./debug-state.ts";
import { fromCents, toCents } from "./money.ts";
import { byteStream, rollWeighted } from "./rng.ts";
import { consumeNonce } from "./seeds.ts";
import { type Colour, COLOURS } from "./sim/config.ts";
import type { Quat, Vec3 } from "./sim/math.ts";
import { type SimResult, simulate } from "./sim/simulate.ts";
import type { Throw } from "./sim/throws.ts";

export type RoundStatus = "open" | "completed";

export interface Outcome {
	/** Decimal string, in multiples of the stake. */
	multiplier: string;
}

export interface PayoutResult {
	total: string;
	wagered: string;
	/** total − wagered; negative when the round pays less than the stake. */
	net: string;
}

/** Provably-fair context for one round (§36). The raw server seed is not
 *  here — it stays in seeds.ts until a rotate reveals it. */
export interface RoundSeed {
	serverSeedHash: string;
	clientSeed: string;
	nonce: number;
}

export interface Round {
	roundId: string;
	playerId: string;
	status: RoundStatus;
	/** Decimal string. */
	stake: string;
	outcome: Outcome;
	payout: PayoutResult;
	seed: RoundSeed;
	createdAt: number;
	completedAt?: number;
}

// --- Dice Magic outcome (BUILD-PLAN Phase 2). Additive for now: the per-player multiplier flow above is replaced by
// shared-round betting in Phase 3, at which point Outcome/rollRound go. ---

export interface DiceResult {
	colour: Colour;
	/** Number facing up when the die came to rest. */
	face: number;
	/** Centre-to-centre distance from the arena centre, cm, quantised to 1e-6. */
	distance: number;
	eliminated: boolean;
	/** face − distance, quantised to 1e-6; null when eliminated (it cannot win). */
	score: number | null;
	position: Vec3;
	orientation: Quat;
}

/** Everything the proof needs (spec §6): enough to replay and compare, without the presentation keyframes. */
export interface DiceOutcome {
	/** Physics config version the round was simulated with. */
	version: string;
	order: Colour[];
	throws: Throw[];
	/** One entry per colour, in COLOURS order. */
	dice: DiceResult[];
	/** Surviving colours sharing the highest score; empty if every die was eliminated. */
	winners: Colour[];
}

/** What the client plays back — never needed to verify or settle. */
export interface DicePlayback {
	keyframeHz: number;
	/** keyframes[frame][colourIndex] = [x, y, z, qw, qx, qy, qz]. */
	keyframes: number[][][];
	/** Seconds into the round each colour is thrown, by COLOURS index. */
	thrownAt: number[];
	duration: number;
}

const round6 = (x: number) => Math.round(x * 1e6) / 1e6;

/** Scores finished dice: face − distance, highest surviving score wins, exact ties at 1e-6 are joint winners. */
export function scoreDice(
	final: Pick<SimResult["final"][number], "colour" | "face" | "distance" | "eliminated" | "position" | "orientation">[]
): {
	dice: DiceResult[];
	winners: Colour[];
} {
	const dice = final.map(f => ({
		colour: f.colour,
		face: f.face,
		distance: f.distance,
		eliminated: f.eliminated,
		score: f.eliminated ? null : round6(f.face - f.distance),
		position: f.position,
		orientation: f.orientation
	}));
	const scores = dice.flatMap(d => (d.score === null ? [] : [d.score]));
	const top = Math.max(...scores);
	return { dice, winners: scores.length ? COLOURS.filter((_, i) => dice[i].score === top) : [] };
}

/** The pure dice roll: deterministic in (serverSeed, clientSeed, nonce, physics config) — what verify replays. */
export function rollDiceRound(
	serverSeed: string,
	clientSeed: string,
	nonce: number
): { outcome: DiceOutcome; playback: DicePlayback } {
	const sim = simulate(serverSeed, clientSeed, nonce);
	const { dice, winners } = scoreDice(sim.final);
	return {
		outcome: { version: sim.version, order: sim.order, throws: sim.throws, dice, winners },
		playback: { keyframeHz: sim.keyframeHz, keyframes: sim.keyframes, thrownAt: sim.thrownAt, duration: sim.duration }
	};
}

const byId = new Map<string, Round>();
const openByPlayer = new Map<string, string>(); // playerId -> roundId

/**
 * The pure provably-fair roll (§11, §36) — deterministic in
 * (serverSeed, clientSeed, nonce) and nothing else. POST /api/game/verify
 * recomputes exactly this, so it must never consult debug/force state.
 */
export function rollRound(serverSeed: string, clientSeed: string, nonce: number): { outcome: Outcome } {
	const stream = byteStream(serverSeed, clientSeed, nonce);
	const { multiplier } =
		OUTCOMES[
			rollWeighted(
				stream,
				OUTCOMES.map(o => o.weight)
			)
		];
	return { outcome: { multiplier } };
}

function generateRound(serverSeed: string, clientSeed: string, nonce: number) {
	// Dev override (§16/§17) — an alternative to the seed, not part of it, so a
	// forced round intentionally will not match POST /api/game/verify.
	// routes/debug.ts has already validated it against the table.
	const { multiplier } = getForcedOutcome();
	return multiplier ? { outcome: { multiplier } } : rollRound(serverSeed, clientSeed, nonce);
}

/** What `stakeCents` pays at `multiplier` (a decimal string), in whole cents, halves rounding up. Integer arithmetic
 *  until the last divide, so no float error can tip a half cent. */
export function payoutCents(stakeCents: number, multiplier: string): number {
	return Math.round((stakeCents * toCents(multiplier)) / 100);
}

export function hasOpenRound(playerId: string): boolean {
	return openByPlayer.has(playerId);
}

export function getOpenRound(playerId: string): Round | undefined {
	const id = openByPlayer.get(playerId);
	return id ? byId.get(id) : undefined;
}

export function getRound(roundId: string): Round | undefined {
	return byId.get(roundId);
}

/** Caller (routes/game.ts) has already validated the stake and the balance. */
export function openRound(playerId: string, stake: string): Round {
	const seed = consumeNonce(playerId);
	const { outcome } = generateRound(seed.serverSeed, seed.clientSeed, seed.nonce);
	const wagered = toCents(stake);
	const total = payoutCents(wagered, outcome.multiplier);
	const round: Round = {
		roundId: randomUUID(),
		playerId,
		status: "open",
		stake,
		outcome,
		payout: {
			total: fromCents(total),
			wagered: fromCents(wagered),
			net: fromCents(total - wagered)
		},
		seed: {
			serverSeedHash: seed.serverSeedHash,
			clientSeed: seed.clientSeed,
			nonce: seed.nonce
		},
		createdAt: Date.now()
	};
	byId.set(round.roundId, round);
	openByPlayer.set(playerId, round.roundId);
	return round;
}

export function settleRound(round: Round): void {
	round.status = "completed";
	round.completedAt = Date.now();
	openByPlayer.delete(round.playerId);
}

/** Wipes every round + open-round pointer — used by POST /api/debug/reset-session. */
export function resetRounds(): void {
	byId.clear();
	openByPlayer.clear();
}

// ponytail: O(n) scan of every round ever opened — fine at dev/mock scale
// (§16, never persisted, wiped on restart); index by playerId if this ever
// needs to handle real volume.
export function listCompleted(playerId: string): Round[] {
	return [...byId.values()]
		.filter(r => r.playerId === playerId && r.status === "completed")
		.sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
}
