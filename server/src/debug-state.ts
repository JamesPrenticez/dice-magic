// In-memory debug state for the /api/debug/* controls (§16, §17). Dev only —
// routes/debug.ts is not registered when config.debugControls is false, so
// nothing here runs in production. No persistence; wiped on restart like every
// other mock-server store.
//
// Kept deliberately dumb: it stores loosely-typed values and validates
// nothing. routes/debug.ts owns validation; rgs.ts and http.ts read these.

/**
 * A forced outcome. `winner`: only books this colour wins alone are picked. `bonus` (twenty, bullseye or max, the
 * game's three bonus payouts): only books whose paying die earned it. On its own the bonus is the bettor's, so their
 * colour must win it; with a `winner`, that colour is the one that earned it. Single-player books only: the multiplayer
 * round loop re-rolls physics, and a bonus is far too rare to wait for that way, so it honours `winner` alone.
 */
export interface ForcedOutcome {
	winner?: string;
	bonus?: string;
}

interface Simulation {
	/** Fixed delay added to every non-debug request, in ms. */
	latencyMs: number;
	/** 0..1 chance each non-debug request fails with a simulated 500. */
	errorRate: number;
	/** Makes every /wallet/play fail the way the real RGS can: gambling limits, slow down, or bets paused (423). */
	playError: PlayError | null;
}

export type PlayError = "ERR_GLE" | "ERR_ACT" | "PAUSED";

let forced: ForcedOutcome = {};
const simulation: Simulation = { latencyMs: 0, errorRate: 0, playError: null };

export function getForcedOutcome(): ForcedOutcome {
	return forced;
}

/** Replaces the forced-outcome override. `{}` clears it. */
export function setForcedOutcome(next: ForcedOutcome): void {
	forced = next;
}

export function getSimulation(): Simulation {
	return simulation;
}

/** Merges the defined fields of `next` into the simulation settings. */
export function setSimulation(next: Partial<Simulation>): void {
	if (next.latencyMs !== undefined) simulation.latencyMs = next.latencyMs;
	if (next.errorRate !== undefined) simulation.errorRate = next.errorRate;
	if (next.playError !== undefined) simulation.playError = next.playError;
}

/** Full snapshot for GET /api/debug/state. */
export function getDebugState() {
	return { forcedOutcome: forced, simulation };
}

const resetHooks: Array<() => void> = [];

/** Lets a game module (rgs.ts, multiplayer/) clear its own state when reset-session drops everything. */
export function onDebugReset(hook: () => void): void {
	resetHooks.push(hook);
}

/** Clears every debug override and runs each module's reset hook — used by reset-session. */
export function resetDebugState(): void {
	for (const hook of resetHooks) hook();
	forced = {};
	simulation.latencyMs = 0;
	simulation.errorRate = 0;
	simulation.playError = null;
}
