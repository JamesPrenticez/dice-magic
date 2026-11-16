// Boot / reconnect reconciliation (docs/ARCHITECTURE.md §30). Sits beside StoreSync as the other half of the "no
// store imports @api" rule: StoreSync handles the reactive effects (the round socket, session expiry), this handles
// the one-shot "pull authoritative state and make the stores match it" that useGameBootstrap runs after
// initSession(). Shared rounds make recovery easy: the current round is public, and the socket resends it on every
// reconnect, so there is no in-flight round id to persist.

import { getCurrent } from "@api";
import { useBalanceStore } from "@stores/balanceStore";
import { useRoundStore } from "@stores/roundStore";
import type { CurrentResponse } from "@type/api";

/**
 * Reconcile the client stores with authoritative server state — on boot after initSession(). Never assumes the
 * last request "probably worked": the server's answer is the only truth.
 *
 * Pass the CurrentResponse from initSession() to reuse its /game/current round-trip on boot; omit it on a bare
 * resync and this fetches its own.
 */
export async function recoverFromServer(current?: CurrentResponse): Promise<void> {
	const state = current ?? (await getCurrent());
	useBalanceStore.getState().setBalance(state.balance, state.currency);
	useRoundStore.getState().applyRound(state.round, state.bet);
}
