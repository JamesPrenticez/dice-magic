// Mock Game Server configuration. Env-driven with dev-safe defaults so the
// server runs with zero setup; production wiring replaces these later (§34).

import { fileURLToPath } from "node:url";

const num = (v: string | undefined, fallback: number) => (v ? Number(v) : fallback);

function serverMode(raw: string | undefined): "single" | "multi" | "both" {
	const mode = raw ?? "single";
	if (mode !== "single" && mode !== "multi" && mode !== "both") {
		throw new Error(`SERVER_MODE must be "single", "multi" or "both", got "${mode}"`);
	}
	return mode;
}

export const config = {
	// Which game this server hosts: `single` = the mock of Stake's RGS (/wallet/*); `multi` = the multiplayer RGS
	// (a shared timed round pushed over a websocket); `both` = the two together on one server and one wallet, for staging
	// with the client's mode switch. README "Game modes".
	mode: serverMode(process.env.SERVER_MODE),
	port: num(process.env.SERVER_PORT ?? process.env.PORT, 4201),
	// The operator handshake the server performs against its own /operator/launch
	// endpoint (§35). Secret is server-side only and never reaches the browser.
	operatorId: process.env.OPERATOR_ID ?? "dev-operator",
	operatorSecret: process.env.OPERATOR_SECRET ?? "dev-operator-secret",
	// Development wallet — assigned on session creation, reset on server start.
	currency: process.env.DEV_CURRENCY ?? "USD",
	startingBalance: process.env.DEV_BALANCE ?? "1000.00",
	// Per-bet stake limits, enforced server-side on every bet (§13). Decimal strings.
	minBet: process.env.DEV_MIN_BET ?? "0.10",
	maxBet: process.env.DEV_MAX_BET ?? "500.00",
	// Where `pnpm math:build` puts the Math SDK's published files (index.json, lookup tables, books).
	dataDir: process.env.MATH_DIR ?? fileURLToPath(new URL("../data", import.meta.url)),
	// Chatty request logging in dev; off in production.
	logRequests: process.env.NODE_ENV !== "production",
	// /api/debug/* controls (forced outcomes, resets, latency/error injection).
	// Never registered in production — the routes simply don't exist there. APP_ENV=staging turns them on for a
	// deployed (NODE_ENV=production) staging server; leave it unset on the public one.
	debugControls: process.env.NODE_ENV !== "production" || process.env.APP_ENV === "staging",
	// Origin of the deployed client (no trailing slash). Dev allows any origin; production allows only this one.
	corsOrigin: process.env.CORS_ORIGIN ?? (process.env.NODE_ENV !== "production" ? "*" : undefined)
};
