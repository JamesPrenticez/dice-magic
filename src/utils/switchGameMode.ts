import { type GameMode, MODE_KEY, MODE_TOGGLE } from "@constants/config";

/**
 * Remembers `mode` and reloads into it. A reload (rather than swapping the backend live) drops the websocket and
 * every store, so nothing from one mode leaks into the other. Does nothing unless VITE_MODE_TOGGLE=true.
 */
export function switchGameMode(mode: GameMode): void {
	if (!MODE_TOGGLE) return;
	try {
		localStorage.setItem(MODE_KEY, mode);
	} catch {
		// Storage disabled (private mode): the ?mode= below still carries the choice through this reload.
	}
	const url = new URL(window.location.href);
	url.searchParams.set("mode", mode);
	window.location.assign(url);
}
