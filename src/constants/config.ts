/**
 * Prefixes every localStorage key (session token, audio settings, …). Change it
 * when you copy the template into a new game, so two games served from the same
 * origin during development don't read each other's state.
 */
export const GAME_ID = "dice-magic";

/** Shown on the loading screen. Also set the `<title>` in index.html. */
export const GAME_TITLE = "Dice Magic";

/**
 * Which backend the client talks to (README "Game modes"):
 *  - `single`: Stake's RGS wallet API; each bet is its own pre-simulated round.
 *  - `multi`: our own multiplayer RGS; every player bets on one shared timed round.
 * VITE_GAME_MODE sets the default and anything else fails the boot. Only when VITE_MODE_TOGGLE=true (staging) may the
 * player override it — with `?mode=` in the URL or the in-game switch, remembered in localStorage. Without the flag the
 * build is fixed to VITE_GAME_MODE (the Stake build): the URL and storage are never read.
 */
export type GameMode = "single" | "multi";
const DEFAULT_MODE = import.meta.env.VITE_GAME_MODE ?? "single";
if (DEFAULT_MODE !== "single" && DEFAULT_MODE !== "multi") {
	throw new Error(`VITE_GAME_MODE must be "single" or "multi", got "${DEFAULT_MODE}"`);
}

/** Whether the player may switch modes. Off in the Stake build. */
export const MODE_TOGGLE = import.meta.env.VITE_MODE_TOGGLE === "true";

/** Where the switch remembers the player's choice. */
export const MODE_KEY = `${GAME_ID}.mode`;

const asMode = (raw: unknown): GameMode | null => (raw === "single" || raw === "multi" ? raw : null);

function readStoredMode(): GameMode | null {
	try {
		return asMode(localStorage.getItem(MODE_KEY));
	} catch {
		return null;
	}
}

function resolveMode(): GameMode {
	if (!MODE_TOGGLE) return DEFAULT_MODE;
	return asMode(new URLSearchParams(window.location.search).get("mode")) ?? readStoredMode() ?? DEFAULT_MODE;
}

export const GAME_MODE: GameMode = resolveMode();

/** Base URL of our game server (the mock Stake RGS in single mode, the multiplayer RGS in multi). VITE_API_BASE_URL. */
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:4201";

/**
 * Whether the /api/debug/* dev controls are available (docs/ARCHITECTURE.md).
 * Set VITE_DEBUG=true in dev; unset for production builds so the debug API
 * helpers refuse to run and any debug UI stays unmounted.
 */
export const DEBUG = import.meta.env.VITE_DEBUG === "true";
