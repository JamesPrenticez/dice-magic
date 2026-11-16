// The multiplayer RGS (SERVER_MODE=multi): one shared timed round that every player bets on, pushed over a websocket.
// Its own module; it shares the HTTP router, sessions, wallet, RNG, physics, debug controls and the SDK-published
// odds (odds.ts) with the Stake mock (routes/rgs.ts). Restored from the `multiplayer-v0` tag.

import type { Server } from "node:http";

import { roundLoop } from "./roundLoop.ts";
import { resetSeeds } from "./seeds.ts";
import { attachWs } from "./ws.ts";
import { onDebugReset } from "../debug-state.ts";
import { loadOdds } from "../odds.ts";

// Route modules self-register on import.
import "./game.ts";
import "./seed.ts";

/** Starts the round loop and the websocket on the already-created http server. */
export function startMultiplayer(server: Server): void {
	loadOdds(); // fail at boot, not at the first settled round, if the SDK output has not been built
	attachWs(server);
	roundLoop.start();
	onDebugReset(() => {
		roundLoop.clearHistory();
		resetSeeds();
	});
}
