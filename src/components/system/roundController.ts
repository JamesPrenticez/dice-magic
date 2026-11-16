// Places the player's bet on the shared round. Rounds run on the server's clock — the round loop pushes every phase
// change over the websocket (StoreSync) — so there is nothing to "open" or "close" here, only the bet. The balance
// shown is always what the server reports afterwards — the client never adjusts it itself (balanceStore).

import { getBalance, placeBet as sendBet } from "@api";
import { useBalanceStore } from "@stores/balanceStore";
import { toWireStart, useBetStore } from "@stores/betStore";
import { useRoundStore } from "@stores/roundStore";

export async function syncBalance() {
	const { balance, currency } = await getBalance();
	useBalanceStore.getState().setBalance(balance, currency);
}

/**
 * Places the composed bet on the current round — or replaces the one already there while betting is open — and
 * refreshes the balance. Does nothing until a colour is picked. Throws (ApiError) if the server refuses it,
 * e.g. `betting_closed`.
 */
export async function placeBet(): Promise<void> {
	const start = toWireStart(useBetStore.getState());
	if (!start) return;
	const { bet } = await sendBet(start);
	useRoundStore.getState().setBet(bet);
	await syncBalance();
}
