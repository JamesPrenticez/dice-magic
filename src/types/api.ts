// The wire contract (docs/ARCHITECTURE.md §5). The mock server mirrors these shapes
// by hand — there is no shared package (server/src/roundLoop.ts, rounds.ts, openapi.yaml).
// Only `@api` imports this to talk to the server; stores and components use the typed
// helpers instead.
//
// Wire rules: camelCase fields; money is always a decimal string ("1.00"),
// never a float; zero-valued fields are emitted, not omitted.
//
// Dice Magic rounds are shared: every player bets on the same global round, which the server
// pushes over a websocket (RoundMessage). HTTP is only for placing the bet and for reads.

export interface SessionResponse {
	sessionToken: string;
	playerId: string;
	currency: string;
	balance: string;
}

export interface BalanceResponse {
	balance: string;
	currency: string;
}

/** Non-2xx responses carry this instead of a result. */
export interface ErrorBody {
	error: { code: string; message: string };
}

// --- The dice and the shared round ---

export type Colour = "red" | "green" | "blue" | "purple";

/** [x, y, z] in cm — z up, the arena centred on the origin. */
export type Vec3 = [number, number, number];
/** Unit quaternion [w, x, y, z]. */
export type Quat = [number, number, number, number];

/** One die's predetermined throw. */
export interface DiceThrow {
	colour: Colour;
	position: Vec3;
	velocity: Vec3;
	angularVelocity: Vec3;
	orientation: Quat;
}

export interface DiceResult {
	colour: Colour;
	/** Number facing up at rest, 1–20. */
	face: number;
	/** Centre of the die to the arena centre, cm. */
	distance: number;
	/** Its centre left the arena — it cannot win. */
	eliminated: boolean;
	/** face − distance; null when eliminated. */
	score: number | null;
	position: Vec3;
	orientation: Quat;
}

/** What the server decided for a round — enough to replay and verify it. */
export interface DiceOutcome {
	/** Physics configuration the round was simulated with. */
	version: string;
	/** Throwing order, first to last. */
	order: Colour[];
	throws: DiceThrow[];
	/** One per colour, in red, green, blue, purple order. */
	dice: DiceResult[];
	/** Surviving colours sharing the highest score; empty if every die was eliminated. */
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

/** Public state of the current shared round. Keys appear only once they may be known: during betting there is
 *  nothing about the outcome here at all. */
export interface RoundSnapshot {
	roundId: string;
	/** Round number — also the nonce the round was rolled with. */
	number: number;
	phase: RoundPhase;
	/** Server clock (ms) when this was sent — compare with Date.now() to correct for clock skew. */
	serverTime: number;
	/** When the current phase ends (ms, server clock). */
	deadline: number;
	/** Commitment published before betting opened. */
	serverSeedHash: string;
	clientSeed: string;
	nonce: number;
	order?: Colour[];
	outcome?: DiceOutcome;
	playback?: Playback;
	/** When the dice start moving (ms, server clock). */
	playbackStartsAt?: number;
	/** Revealed at results; hashes to serverSeedHash. */
	serverSeed?: string;
	/** Dev only: a forced winner re-rolled the seed, so the round will not verify. */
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
	/** Decimal string — what the bet pays if its colour wins alone, as the server computes it. */
	potentialPayout: string;
	/** Decimal string, present once settled: "0.00" for a loss, the stake for a refund. */
	payout?: string;
}

/** A websocket push. "state" on connect and at every phase change; "settled" when results are in — which omits the
 *  playback keyframes (the client already has them from "playing"). `bet` is the receiving player's own. */
export interface RoundMessage {
	type: "state" | "settled";
	round: RoundSnapshot;
	bet: Bet | null;
}

/** POST /api/game/current — balance plus the current shared round and the caller's bet on it. */
export interface CurrentResponse {
	balance: string;
	currency: string;
	round: RoundSnapshot;
	bet: Bet | null;
}

// --- Betting — POST /api/game/play, the { message: { start } } envelope ---

export interface StartMessage {
	/** Decimal string. */
	stake: string;
	colour: Colour;
}

export interface PlayRequest {
	message: { start: StartMessage };
}

/** POST /api/game/play response envelope. Placing again before betting closes replaces the bet. */
export interface PlayResponse {
	message: {
		roundId: string;
		bet: Bet;
		/** Always "0" here — NOT authoritative. Read balance from getBalance(). */
		metadata: { balance: string };
	};
	roundId: string;
}

/** One settled bet, from GET /api/game/history. */
export interface HistoryEntry extends Bet {
	number: number;
	winners: Colour[];
	completedAt: string; // ISO-8601
}

/** GET /api/game/history — the last settled bets, newest first. */
export interface HistoryResponse {
	bets: HistoryEntry[];
}

// --- Provably-fair seeds — /api/seed/*, POST /api/game/verify ---

/** POST /api/seed/current — active seed context. */
export interface SeedResponse {
	serverSeedHash: string;
	clientSeed: string;
	nonce: number;
}

/** POST /api/seed/upcoming — hash of the next server seed, active after a rotate. */
export interface UpcomingSeedResponse {
	serverSeedHash: string;
}

/** POST /api/seed/reveal — a rotated-away pair with the server seed disclosed. */
export interface RevealedSeedResponse {
	serverSeed: string;
	serverSeedHash: string;
	clientSeed: string;
	nonce: number;
}

/** POST /api/game/verify — a round replayed from its revealed seed triple. Compare `diceOutcome` to the round's
 *  published outcome; a match is the proof. */
export interface VerifyResponse {
	serverSeedHash: string;
	clientSeed: string;
	nonce: number;
	diceOutcome: DiceOutcome;
}

// --- Dev controls — /api/debug/*, gated by VITE_DEBUG, absent in production ---

/** Re-rolls every round until this colour wins alone. `{}` clears the override. */
export interface ForcedOutcome {
	winner?: Colour;
}

export interface DebugSimulation {
	/** Fixed delay added to every non-debug request, in ms. */
	latencyMs: number;
	/** 0..1 chance each non-debug request fails with a simulated 500. */
	errorRate: number;
}

/** GET /api/debug/state, and the echo returned by force-outcome / simulate. */
export interface DebugStateResponse {
	forcedOutcome: ForcedOutcome;
	simulation: DebugSimulation;
}
