// Boot reconciliation (docs/ARCHITECTURE.md §30). Sits beside StoreSync as the other half of the "no store imports
// @api" rule: StoreSync handles the reactive effects (session expiry, settling a finished round), this handles the
// one-shot "pull authoritative state and make the stores match it" that useGameBootstrap runs after initSession().

import { getCurrent } from "@api";
import { useBalanceStore } from "@stores/balanceStore";
import { useRoundStore } from "@stores/roundStore";
import type { CurrentResponse } from "@type/api";

/**
 * Reconcile the client stores with authoritative server state — on boot after initSession(). Never assumes the
 * last request "probably worked": the server's answer is the only truth. A round the server still holds (a win that
 * was never ended) is replayed from the start and then settled like any other.
 *
 * Pass the CurrentResponse from initSession() to reuse its round-trip on boot; omit it on a bare resync and this
 * fetches its own.
 */
export async function recoverFromServer(current?: CurrentResponse): Promise<void> {
	const state = current ?? (await getCurrent());
	useBalanceStore.getState().setBalance(state.balance, state.currency);
	if (state.round) useRoundStore.getState().startRound(state.round);
	else useRoundStore.getState().clearRound();
}
