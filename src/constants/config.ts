/**
 * Prefixes every localStorage key (session token, audio settings, …). Change it
 * when you copy the template into a new game, so two games served from the same
 * origin during development don't read each other's state.
 */
export const GAME_ID = "dice-magic";

/** Shown on the loading screen. Also set the `<title>` in index.html. */
export const GAME_TITLE = "Dice Magic";

/** Base URL of the game server. Override with VITE_API_BASE_URL. */
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:4201";

/**
 * Whether the /api/debug/* dev controls are available (docs/ARCHITECTURE.md).
 * Set VITE_DEBUG=true in dev; unset for production builds so the debug API
 * helpers refuse to run and any debug UI stays unmounted.
 */
export const DEBUG = import.meta.env.VITE_DEBUG === "true";
