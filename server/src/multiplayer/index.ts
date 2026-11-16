// The multiplayer RGS (SERVER_MODE=multi): one shared timed round that every player bets on, pushed over a websocket.
// Its own module; it shares only the HTTP router, sessions, wallet, RNG, physics and debug controls with the Stake mock
// (routes/rgs.ts). Restored from the `multiplayer-v0` tag.

import type { Server } from "node:http";

import { roundLoop } from "./roundLoop.ts";
import { resetSeeds } from "./seeds.ts";
import { attachWs } from "./ws.ts";
import { onDebugReset } from "../debug-state.ts";

// Route modules self-register on import.
import "./game.ts";
import "./seed.ts";

/** Starts the round loop and the websocket on the already-created http server. */
export function startMultiplayer(server: Server): void {
	attachWs(server);
	roundLoop.start();
	onDebugReset(() => {
		roundLoop.clearHistory();
		resetSeeds();
	});
}
