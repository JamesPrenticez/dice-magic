// Mock Game Server entry point. A real HTTP service (§16) — run with `pnpm dev:server`. Node strips the TypeScript
// types natively (Node 22.6+). SERVER_MODE picks the game it hosts (README "Game modes"): the Stake RGS mock
// (`single`, default), the multiplayer RGS (`multi`), or both (`both`, for staging with the client's mode switch).

import { createServer } from "node:http";

import { config } from "./config.ts";
import { handle, route } from "./http.ts";

// Route modules self-register on import.
import "./routes/operator.ts";
import "./routes/session.ts";
import "./routes/docs.ts";

// Only the chosen game is loaded, so `multi` never needs the Math SDK books and `single` never starts a round loop; `both` is the two on one server.
if (config.mode !== "multi") await import("./routes/rgs.ts");

// Dev-only /api/debug/* controls — the module self-checks config.debugControls and registers nothing in
// production (§16).
import "./routes/debug.ts";

route("GET", "/api/health", () => ({ status: "ok", mode: config.mode, uptime: process.uptime() }));

const server = createServer(handle);
if (config.mode !== "single") (await import("./multiplayer/index.ts")).startMultiplayer(server);

server.listen(config.port, () => {
	console.log(`Mock Game Server (${config.mode}) listening on http://127.0.0.1:${config.port}`);
});
