// The multiplayer RGS wire contract (docs/ARCHITECTURE.md §5), as the client sees it in `multi` mode: one shared
// timed round that every player bets on, pushed over a websocket (RoundMessage); HTTP is only for placing the bet and
// for reads. Only `src/api/multiplayer.ts` talks to it. Wire rules: camelCase; money is a decimal string ("1.00").
// Last implemented in the `multiplayer-v0` tag.

import type { Colour, DiceResult, Quat, Vec3 } from "./api";

/** One die's predetermined throw. */
export interface DiceThrow {
	colour: Colour;
	position: Vec3;
	velocity: Vec3;
	angularVelocity: Vec3;
	orientation: Quat;
}

export interface DiceOutcome {
	version: string;
	order: Colour[];
	throws: DiceThrow[];
	dice: DiceResult[];
	winners: Colour[];
}

/** What the scene renders: keyframes[frame][colourIndex] = [x, y, z, qw, qx, qy, qz]. */
export interface Playback {
	keyframeHz: number;
	keyframes: number[][][];
	/** Seconds after `playbackStartsAt` that each colour is thrown, by colour index. */
	thrownAt: number[];
	/** Seconds of motion. */
	duration: number;
}

export type RoundPhase = "betting" | "playing" | "results";

/** Public state of the current shared round. Outcome keys appear only once they may be known. */
export interface RoundSnapshot {
	roundId: string;
	number: number;
	phase: RoundPhase;
	/** Server clock (ms) when this was sent — compare with Date.now() to correct for clock skew. */
	serverTime: number;
	/** When the current phase ends (ms, server clock). */
	deadline: number;
	serverSeedHash: string;
	clientSeed: string;
	nonce: number;
	order?: Colour[];
	outcome?: DiceOutcome;
	playback?: Playback;
	/** When the dice start moving (ms, server clock). */
	playbackStartsAt?: number;
	serverSeed?: string;
	forced?: boolean;
}

export type BetStatus = "open" | "won" | "lost" | "refunded";

/** The player's own bet on a round. */
export interface Bet {
	id: string;
	roundId: string;
	colour: Colour;
	/** Decimal string. */
	stake: string;
	status: BetStatus;
	/** Decimal string — what the bet pays if its colour wins alone. */
	potentialPayout: string;
	/** Decimal string, present once settled. */
	payout?: string;
}

/** A websocket push. "settled" omits the playback keyframes (the client already has them from "playing"). */
export interface RoundMessage {
	type: "state" | "settled";
	round: RoundSnapshot;
	bet: Bet | null;
}

/** GET /api/game/balance. */
export interface MpBalanceResponse {
	balance: string;
	currency: string;
}

/** POST /api/game/play — placing again before betting closes replaces the bet. */
export interface MpPlayResponse {
	message: { roundId: string; bet: Bet };
	roundId: string;
}
