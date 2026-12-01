// /api/debug/* — development controls (§16, §17). Unauthenticated by design:
// the client gates them behind VITE_DEBUG instead, and the routes are only
// registered when config.debugControls is true, so they don't exist in
// production at all.
//
// Covers: force the winning colour, reset balance, reset session, simulated
// latency/errors. Each game module clears its own rounds on reset-session via onDebugReset (debug-state.ts).

import { config } from "../config.ts";
import { getDebugState, type PlayError, resetDebugState, setForcedOutcome, setSimulation } from "../debug-state.ts";
import { HttpError, route } from "../http.ts";
import { toCents } from "../money.ts";
import { adjustBalance, requireSession, resetBalances, resetSessions } from "../sessions.ts";
import { COLOURS } from "../sim/config.ts";

/** The /wallet/play failures the mock can be told to produce. */
const PLAY_ERRORS: readonly string[] = ["ERR_GLE", "ERR_ACT", "PAUSED"];

/** The bonus payouts a round can be forced to carry (a plain win is just a win). */
const BONUSES: readonly string[] = ["twenty", "bullseye", "max"];

/** The most one add-funds call may credit — a sanity cap, not a game rule. */
const MAX_FUNDS = "1000000.00";
const MAX_FUNDS_CENTS = toCents(MAX_FUNDS);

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

	// Body: { winner?, bonus? } — a colour that must win alone, and/or a bonus payout (twenty, bullseye, max) the paying
	// die must have earned (see ForcedOutcome). {} clears it.
	route("POST", "/api/debug/force-outcome", ctx => {
		const { winner, bonus } = (ctx.body ?? {}) as { winner?: unknown; bonus?: unknown };
		if (winner != null && (typeof winner !== "string" || !(COLOURS as readonly string[]).includes(winner))) {
			throw new HttpError(400, "invalid_debug_request", `winner must be one of: ${COLOURS.join(", ")}`);
		}
		if (bonus != null && (typeof bonus !== "string" || !BONUSES.includes(bonus))) {
			throw new HttpError(400, "invalid_debug_request", `bonus must be one of: ${BONUSES.join(", ")}`);
		}
		setForcedOutcome({
			...(winner ? { winner: winner as string } : {}),
			...(bonus ? { bonus: bonus as string } : {})
		});
		return getDebugState();
	});

	// Body: { latencyMs?, errorRate? } — only the provided fields change.
	route("POST", "/api/debug/simulate", ctx => {
		const body = (ctx.body ?? {}) as { latencyMs?: unknown; errorRate?: unknown; playError?: unknown };
		const errorRate = optNumber(body.errorRate, "errorRate");
		if (errorRate !== undefined && errorRate > 1) {
			throw new HttpError(400, "invalid_debug_request", "errorRate must be between 0 and 1");
		}
		const { playError } = body;
		if (playError != null && !PLAY_ERRORS.includes(playError as PlayError)) {
			throw new HttpError(400, "invalid_debug_request", `playError must be null or one of: ${PLAY_ERRORS.join(", ")}`);
		}
		setSimulation({
			latencyMs: optNumber(body.latencyMs, "latencyMs"),
			errorRate,
			...(playError === undefined ? {} : { playError: playError as PlayError | null })
		});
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

	// Body: { amount } decimal string, > 0 and at most MAX_FUNDS — credits the *calling* session (bearer token), so a
	// second player's wallet is untouched. The other debug routes are unauthenticated; this one has to know whose.
	route("POST", "/api/debug/add-funds", ctx => {
		const session = requireSession(ctx);
		const amount = (ctx.body as { amount?: unknown } | undefined)?.amount;
		const cents = typeof amount === "string" ? toCents(amount) : NaN;
		if (!(cents > 0) || cents > MAX_FUNDS_CENTS) {
			throw new HttpError(
				400,
				"invalid_debug_request",
				`amount must be a decimal string above 0 and up to ${MAX_FUNDS}`
			);
		}
		adjustBalance(session, cents);
		return { balance: session.balance, currency: session.currency };
	});

	// Drops every session + round + debug override. The client's token dies and it re-launches.
	route("POST", "/api/debug/reset-session", () => {
		resetSessions();
		resetDebugState();
		return { ok: true };
	});
}
