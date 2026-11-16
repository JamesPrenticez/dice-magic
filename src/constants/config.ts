/**
 * Prefixes every localStorage key (session token, audio settings, …). Change it
 * when you copy the template into a new game, so two games served from the same
 * origin during development don't read each other's state.
 */
export const GAME_ID = "dice-magic";

/** Shown on the loading screen. Also set the `<title>` in index.html. */
export const GAME_TITLE = "Dice Magic";

/**
 * Which backend the client talks to (README "Game modes"). Set VITE_GAME_MODE at build time:
 *  - `single` (default): Stake's RGS wallet API; each bet is its own pre-simulated round.
 *  - `multi`: our own multiplayer RGS; every player bets on one shared timed round.
 * Anything else fails the boot rather than silently picking a mode.
 */
export type GameMode = "single" | "multi";
const RAW_MODE = import.meta.env.VITE_GAME_MODE ?? "single";
if (RAW_MODE !== "single" && RAW_MODE !== "multi") {
	throw new Error(`VITE_GAME_MODE must be "single" or "multi", got "${RAW_MODE}"`);
}
export const GAME_MODE: GameMode = RAW_MODE;

/** Base URL of our game server (the mock Stake RGS in single mode, the multiplayer RGS in multi). VITE_API_BASE_URL. */
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:4201";

/**
 * Whether the /api/debug/* dev controls are available (docs/ARCHITECTURE.md).
 * Set VITE_DEBUG=true in dev; unset for production builds so the debug API
 * helpers refuse to run and any debug UI stays unmounted.
 */
export const DEBUG = import.meta.env.VITE_DEBUG === "true";
