// The wire contract (docs/ARCHITECTURE.md §5). The mock server mirrors these shapes
// by hand — there is no shared package. Only `@api` imports this to talk to the
// server; stores and components use the typed helpers instead.
//
// Wire rules: camelCase fields; money is always a decimal string ("1.00"),
// never a float; zero-valued fields are emitted, not omitted.
//
// A new game extends this file: add its own fields to `StartMessage` (what the
// player chooses) and `Outcome` (what the server decided), and mirror them in
// server/src/rounds.ts and server/openapi.yaml.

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

/** POST /api/game/current — balance plus any in-progress round to resume. */
export interface CurrentResponse {
	balance: string;
	currency: string;
	active: boolean;
	roundId?: string;
	/** The open round's stake — present only when active. The outcome and payout are deliberately withheld
	 *  here; call getRound(roundId) for the full result to resume presentation from. */
	stake?: string;
}

/** Non-2xx responses carry this instead of a result. */
export interface ErrorBody {
	error: { code: string; message: string };
}

/** What the server decided for a round. Extend with the game's own fields (symbols, positions, …). */
export interface Outcome {
	/** Decimal string, in multiples of the stake. "0.00" is a loss; below 1 is a partial return. */
	multiplier: string;
}

/** Provably-fair context recorded with a round. The raw server seed is withheld until it is
 *  rotated away and revealed. */
export interface RoundSeed {
	serverSeedHash: string;
	clientSeed: string;
	nonce: number;
}

// --- Round play — POST /api/game/play, the { message: { <oneVariant> } } envelope ---

export interface StartMessage {
	/** Decimal string. Add the game's other bet choices here. */
	stake: string;
}

export interface CompleteMessage {
	roundId: string;
}

/** Exactly one variant set. */
export type PlayMessage = { start: StartMessage } | { complete: CompleteMessage };

export interface PlayRequest {
	message: PlayMessage;
}

export interface PayoutResult {
	/** Decimal string — the stake times the outcome's multiplier; what `complete` credits to balance. */
	total: string;
	/** Decimal string — the stake; what `start` already debited. */
	wagered: string;
	/** Decimal string — `total` − `wagered`; negative (leading "-") when the round pays less than the stake. */
	net: string;
}

export interface RoundResult {
	roundId: string;
	/** Decimal string. */
	stake: string;
	outcome: Outcome;
	payout: PayoutResult;
	/** Always "0" on /game/play responses — NOT authoritative. Read balance from getBalance(). */
	metadata: { balance: string };
}

/** POST /api/game/play response envelope. */
export interface PlayResponse {
	message: RoundResult;
	roundId: string;
}

export type RoundStatus = "open" | "completed";

/** GET /api/game/round/{id} — always full detail, regardless of status. */
export interface RoundDetailResponse {
	roundId: string;
	status: RoundStatus;
	stake: string;
	outcome: Outcome;
	payout: PayoutResult;
	seed: RoundSeed;
}

export interface HistoryEntry {
	roundId: string;
	stake: string;
	outcome: Outcome;
	payout: PayoutResult;
	seed: RoundSeed;
	completedAt: string; // ISO-8601
}

/** GET /api/game/history — full list, no pagination. */
export interface HistoryResponse {
	rounds: HistoryEntry[];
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

/** POST /api/game/verify — a round recomputed from a seed triple. Compare it to the round's stored outcome;
 *  a match is the proof. */
export interface VerifyResponse {
	serverSeedHash: string;
	clientSeed: string;
	nonce: number;
	outcome: Outcome;
}

// --- Dev controls — /api/debug/*, gated by VITE_DEBUG, absent in production ---

/** Pins every round to one multiplier from the server's table. `{}` clears the override. */
export interface ForcedOutcome {
	multiplier?: string;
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
