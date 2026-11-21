// Dev controls (/api/debug/*), identical on every backend. No-op unless VITE_DEBUG=true; the routes don't exist on a
// production server anyway. Unauthenticated by design (the gate is VITE_DEBUG) except add-funds, which has to know
// whose wallet.

import { DEBUG } from "@constants/config";
import type { Balance, DebugStateResponse, ForcedOutcome, RgsPlayError } from "@type/api";

import { ApiError, requestJson } from "./shared";

/** `base` is the server origin; `bearer` the caller's session token for add-funds, `post` the adapter's own poster. */
export function createDebugApi(
	base: () => string,
	bearer: () => string | null,
	post: <T>(path: string, body?: unknown, headers?: Record<string, string>) => Promise<T>
) {
	const guard = () => {
		if (!DEBUG) throw new ApiError(0, "debug_disabled", "Debug controls require VITE_DEBUG=true");
	};
	const debugPost = <T>(path: string, body?: unknown, headers?: Record<string, string>) => {
		guard();
		return post<T>(path, body ?? {}, headers);
	};

	return {
		/** Only pick rounds this colour wins alone; `{}` clears the override. */
		forceOutcome: (outcome: ForcedOutcome) => debugPost<DebugStateResponse>("/api/debug/force-outcome", outcome),
		/** Arm simulated latency/errors; pass only the fields you want to change. */
		simulateConditions: (sim: { latencyMs?: number; errorRate?: number; playError?: RgsPlayError | null }) =>
			debugPost<DebugStateResponse>("/api/debug/simulate", sim),
		/** Credit the caller's own wallet with `amount` (a decimal string) and return the new balance. */
		addFunds: (amount: string) =>
			debugPost<Balance>("/api/debug/add-funds", { amount }, { authorization: `Bearer ${bearer()}` }),
		/** Reset every dev wallet — omit `balance` for the configured starting amount. */
		resetBalance: (balance?: string) => debugPost<{ ok: true }>("/api/debug/reset-balance", balance ? { balance } : {}),
		/** Drop every session; the current one dies and the client re-launches. */
		resetSession: () => debugPost<{ ok: true }>("/api/debug/reset-session"),
		getDebugState: () => {
			guard();
			return requestJson<DebugStateResponse>(`${base()}/api/debug/state`, {});
		}
	};
}
