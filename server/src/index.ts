// Mock Game Server entry point. A real HTTP service (§16) — run with
// `pnpm dev:server`. Node strips the TypeScript types natively (Node 22.6+).

import { createServer } from "node:http";

import { config } from "./config.ts";
import { handle, route } from "./http.ts";
import { roundLoop } from "./roundLoop.ts";
import { attachWs } from "./ws.ts";

// Route modules self-register on import.
import "./routes/operator.ts";
import "./routes/session.ts";
import "./routes/game.ts";
import "./routes/seed.ts";
import "./routes/rgs.ts";
import "./routes/docs.ts";
// Dev-only /api/debug/* controls — the module self-checks config.debugControls
// and registers nothing in production (§16).
import "./routes/debug.ts";

route("GET", "/api/health", () => ({ status: "ok", uptime: process.uptime() }));

const server = createServer(handle);
attachWs(server);
roundLoop.start();

server.listen(config.port, () => {
	console.log(`Mock Game Server listening on http://127.0.0.1:${config.port}`);
});
