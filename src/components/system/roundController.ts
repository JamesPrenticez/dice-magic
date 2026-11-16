// Places the player's bet and settles the round once its replay is over. Each bet is its own server-dealt round
// (docs/ARCHITECTURE.md §9): the server picks the outcome at play, the client replays it, then asks the server to end
// the round, which pays it. The balance shown is always what the server reports — the client never adjusts it itself
// (balanceStore).

import { endRound, getBalance, placeBet as sendBet } from "@api";
import { useBalanceStore } from "@stores/balanceStore";
import { toWireStart, useBetStore } from "@stores/betStore";
import { useRoundStore } from "@stores/roundStore";

export async function syncBalance() {
	const { balance, currency } = await getBalance();
	useBalanceStore.getState().setBalance(balance, currency);
}

/**
 * Places the composed bet and starts replaying the round the server dealt. The balance shown drops by the stake now
 * (the server has debited it); a win is credited when the round ends. Does nothing until a colour is picked, or
 * while the last round is still playing. Throws (ApiError) if the server refuses it, e.g. `ERR_IPB`.
 */
export async function placeBet(): Promise<void> {
	const start = toWireStart(useBetStore.getState());
	const { round, finished } = useRoundStore.getState();
	if (!start || (round && !finished)) return;
	const { balance, currency, round: dealt } = await sendBet(start);
	useBalanceStore.getState().setBalance(balance, currency);
	useRoundStore.getState().startRound(dealt);
}

/** Called when the replay ends: ends the round if it pays (a win or a refund), shows the new balance, unlocks betting. */
export async function settleRound(): Promise<void> {
	const { round, finishRound } = useRoundStore.getState();
	if (!round) return;
	if (round.active) {
		const { balance, currency } = await endRound();
		useBalanceStore.getState().setBalance(balance, currency);
	}
	finishRound();
}
