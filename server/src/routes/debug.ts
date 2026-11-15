// /api/debug/* — development controls (§16, §17). Unauthenticated by design:
// the client gates them behind VITE_DEBUG instead, and the routes are only
// registered when config.debugControls is true, so they don't exist in
// production at all.
//
// Covers: force outcome, reset balance, reset session, simulated
// latency/errors. Deterministic seeded outcomes are the provably-fair RNG
// instead — see server/src/rng.ts and the /api/seed/* endpoints.

import { config } from "../config.ts";
import { MULTIPLIERS } from "../constants.ts";
import { getDebugState, resetDebugState, setForcedOutcome, setSimulation } from "../debug-state.ts";
import { HttpError, route } from "../http.ts";
import { toCents } from "../money.ts";
import { resetRounds } from "../rounds.ts";
import { resetSeeds } from "../seeds.ts";
import { resetBalances, resetSessions } from "../sessions.ts";

function optNumber(value: unknown, field: string, min = 0): number | undefined {
	if (value == null) return undefined;
	if (typeof value !== "number" || !Number.isFinite(value) || value < min) {
		throw new HttpError(400, "invalid_debug_request", `${field} must be a number >= ${min}`);
	}
	return value;
}

// Not registered at all in production — the routes 404 like any other unknown path.
if (config.debugControls) {
	route("GET", "/api/debug/state", () => getDebugState());

	// Body: { multiplier? } — pins every round to that multiplier from the table. {} clears it.
	route("POST", "/api/debug/force-outcome", ctx => {
		const { multiplier } = (ctx.body ?? {}) as { multiplier?: unknown };
		if (multiplier != null && (typeof multiplier !== "string" || !MULTIPLIERS.includes(multiplier))) {
			throw new HttpError(400, "invalid_debug_request", `multiplier must be one of: ${MULTIPLIERS.join(", ")}`);
		}
		setForcedOutcome(multiplier ? { multiplier: multiplier as string } : {});
		return getDebugState();
	});

	// Body: { latencyMs?, errorRate? } — only the provided fields change.
	route("POST", "/api/debug/simulate", ctx => {
		const body = (ctx.body ?? {}) as { latencyMs?: unknown; errorRate?: unknown };
		const errorRate = optNumber(body.errorRate, "errorRate");
		if (errorRate !== undefined && errorRate > 1) {
			throw new HttpError(400, "invalid_debug_request", "errorRate must be between 0 and 1");
		}
		setSimulation({ latencyMs: optNumber(body.latencyMs, "latencyMs"), errorRate });
		return getDebugState();
	});

	// Body: { balance? } decimal string — defaults to the configured starting balance.
	route("POST", "/api/debug/reset-balance", ctx => {
		const balance = (ctx.body as { balance?: unknown } | undefined)?.balance;
		if (balance != null && (typeof balance !== "string" || !(toCents(balance) >= 0))) {
			throw new HttpError(400, "invalid_debug_request", "balance must be a non-negative decimal string");
		}
		resetBalances(balance as string | undefined);
		return { ok: true };
	});

	// Drops every session + round + debug override. The client's token dies and it re-launches.
	route("POST", "/api/debug/reset-session", () => {
		resetSessions();
		resetRounds();
		resetSeeds();
		resetDebugState();
		return { ok: true };
	});
}
