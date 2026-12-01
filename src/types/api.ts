import type { Bet } from "./multiplayer";

// The wire contract (docs/ARCHITECTURE.md §5): Stake's RGS wallet API, which the mock server in server/ mirrors
// (server/src/routes/rgs.ts). Only `@api` imports the Rgs* types to talk to the server and turns them into the domain
// types below; stores and components only ever see those.
//
// Wire rules: money is an integer with six decimals (1_000_000 = 1.00); the client's own money is a decimal string
// ("1.00"), converted at the `@api` boundary. A bet mode is a colour.

/** Non-2xx responses from the RGS carry this: `error` is an `ERR_*` code. */
export interface RgsErrorBody {
	error: string;
	message: string;
}

export interface RgsBalance {
	/** Micro-units: 1_000_000 = 1.00. */
	amount: number;
	currency: string;
}

// --- The dice ---

export type Colour = "red" | "green" | "blue" | "purple";

/** [x, y, z] in cm — z up, the arena centred on the origin. */
export type Vec3 = [number, number, number];
/** Unit quaternion [w, x, y, z]. */
export type Quat = [number, number, number, number];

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

/** What the paying die earned beyond a plain win: a 20, a place in the bullseye, or both (the max win). */
export type Bonus = "twenty" | "bullseye" | "max";

/** How a die was thrown: a high soft lob or a gentle roll to the middle, or a low fast strike at another die. */
export type ThrowKind = "lob" | "drive" | "strike";

export interface ThrowInfo {
	colour: Colour;
	kind: ThrowKind;
	/** The die a strike was aimed at. */
	target?: Colour;
}

/** A die knocked out of the arena by another; `at` is seconds into the playback. */
export interface KnockoutInfo {
	by: Colour;
	victim: Colour;
	at: number;
}

/** One pre-simulated round — what a book's `diceRound` event carries. The client only replays it. */
export interface DiceRound {
	/** Physics configuration the round was simulated with. */
	version: string;
	/** Throwing order, first to last. */
	order: Colour[];
	/** One per colour, in red, green, blue, purple order. */
	dice: DiceResult[];
	/** Surviving colours sharing the highest score; empty if every die was eliminated. */
	winners: Colour[];
	/** What the die that pays earned (the bettor's own if it won, else the winner's): null for a plain win or none. Only
	 *  a single-player book says; a shared round does not. */
	bonus?: Bonus | null;
	keyframeHz: number;
	/** keyframes[frame][colourIndex] = [x, y, z, qw, qx, qy, qz]. */
	keyframes: number[][][];
	/** Seconds after the dice start moving that each colour is thrown, by colour index. */
	thrownAt: number[];
	/** Seconds of motion. */
	duration: number;
	/** How each die was thrown, in throwing order. Absent from rounds that predate throw types. */
	throws?: ThrowInfo[];
	/** Dice knocked out by another die. Absent from rounds that predate throw types. */
	knockouts?: KnockoutInfo[];
}

export interface DiceRoundEvent extends DiceRound {
	index: number;
	type: "diceRound";
	id: number;
}

export interface FinalWinEvent {
	index: number;
	type: "finalWin";
	/** Integer, 100 = 1.0x. */
	amount: number;
}

export type RgsEvent = DiceRoundEvent | FinalWinEvent;

// --- RGS endpoints: every request carries `sessionID`; POST /wallet/play also `amount` and `mode`. ---

export interface RgsRound {
	betID: string;
	/** The colour bet on. */
	mode: Colour;
	/** Micro-units staked. */
	amount: number;
	/** Decimal: 3.8 is 3.8x the stake. */
	payoutMultiplier: number;
	/** Micro-units this round pays. */
	payout: number;
	/** True while the round still has to be ended (/wallet/end-round) to be paid. */
	active: boolean;
	/** The book's events. */
	state: RgsEvent[];
	event?: string;
}

export interface RgsBetConfig {
	minBet: number;
	maxBet: number;
	stepBet: number;
	defaultBetLevel: number;
	betLevels: number[];
}

/** POST /wallet/authenticate — the active (unpaid) round is returned so a reload can resume it. */
export interface AuthenticateResponse {
	balance: RgsBalance;
	config: RgsBetConfig;
	/** Only present while the player has an unfinished round. */
	round?: RgsRound;
}

/** POST /wallet/play. */
export interface PlayResponse {
	balance: RgsBalance;
	round: RgsRound;
}

/** POST /wallet/balance and POST /wallet/end-round. */
export interface BalanceResponse {
	balance: RgsBalance;
}

/** GET /bet/replay/{game}/{version}/{mode}/{event}: a finished round by its simulation id. Needs no session. */
export interface RgsReplay {
	/** Decimal: 3.8 is 3.8x the stake. */
	payoutMultiplier: number;
	/** A bet costs this times the stake. */
	costMultiplier: number;
	/** The book's events; omitted when the event has none. */
	state?: RgsEvent[];
}

// --- What the rest of the client sees ---

/** POST /api/session — the dev mock's launch; its token is the RGS sessionID. Production gets `sessionID` in the URL. */
export interface SessionResponse {
	sessionToken: string;
	playerId: string;
	currency: string;
	balance: string;
}

/** A round to replay. Money is decimal strings. The bet fields are absent when the player is only watching a shared
 *  round they did not bet on (multi mode); a single-player round always has them. */
export interface Round {
	betId?: string;
	/** The book's simulation id: what a bet replay names as its `event`. Absent for a shared (multi) round. */
	simId?: number;
	/** The colour the player bet on. */
	colour?: Colour;
	/** Decimal string. */
	stake?: string;
	/** Decimal string — what the round pays (0.00 for a loss, the stake for a refund). */
	payout?: string;
	/** What the round pays as a multiple of the stake, as the server priced it (3.22 is 3.22x). Display only: a shared
	 *  round does not say. */
	payoutMultiplier?: number;
	/** Still has to be ended to pay out. */
	active: boolean;
	dice: DiceRound;
}

/** A round fetched for bet replay: the round to play, plus the multipliers its cost and payout come from. */
export interface ReplayRound extends Round {
	costMultiplier: number;
	payoutMultiplier: number;
}

export interface Balance {
	/** Decimal string. */
	balance: string;
	currency: string;
}

/** Balance plus the round to resume, if there is one. */
export interface CurrentResponse extends Balance {
	round: Round | null;
}

/** A bet as the player composes it. */
export interface StartMessage {
	/** Decimal string. */
	stake: string;
	colour: Colour;
}

/** A placed bet: the debited balance, plus either the round to replay (single) or the bet taken on the shared round
 *  (multi — the round itself arrives by push). */
export interface PlayResult extends Balance {
	round?: Round;
	bet?: Bet;
}

// --- Dev controls — /api/debug/*, gated by VITE_DEBUG, absent in production ---

/** Only picks rounds this colour wins alone, and/or whose paying die earned this bonus (with no colour, the bettor's
 *  own die: they must win it). `{}` clears the override. */
export interface ForcedOutcome {
	winner?: Colour;
	bonus?: Bonus;
}

export interface DebugSimulation {
	/** Fixed delay added to every non-debug request, in ms. */
	latencyMs: number;
	/** 0..1 chance each non-debug request fails with a simulated 500. */
	errorRate: number;
	/** Makes every /wallet/play fail as the RGS can: gambling limits, slow down, or bets paused (423). */
	playError: RgsPlayError | null;
}

export type RgsPlayError = "ERR_GLE" | "ERR_ACT" | "PAUSED";

/** GET /api/debug/state, and the echo returned by force-outcome / simulate. */
export interface DebugStateResponse {
	forcedOutcome: ForcedOutcome;
	simulation: DebugSimulation;
}
