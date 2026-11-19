// Places the player's bet and settles the round once its replay is over. Each bet is its own server-dealt round
// (docs/ARCHITECTURE.md §9): the server picks the outcome at play, the client replays it, then asks the server to end
// the round, which pays it. The balance shown is always what the server reports — the client never adjusts it itself
// (balanceStore).

import { endRound, getBalance, placeBet as sendBet } from "@api";
import { useBalanceStore } from "@stores/balanceStore";
import { toWireStart, useBetStore } from "@stores/betStore";
import { useRoundStore } from "@stores/roundStore";
import { useSharedRoundStore } from "@stores/sharedRoundStore";
import type { RoundMessage } from "@type/multiplayer";
import { SOLO_ANNOUNCE_MS } from "@utils/playback";
import { toReplay } from "@utils/sharedRound";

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
	const { balance, currency, round: dealt, bet } = await sendBet(start);
	useBalanceStore.getState().setBalance(balance, currency);
	if (dealt) useRoundStore.getState().startRound(dealt, Date.now(), SOLO_ANNOUNCE_MS); // single: the round comes back with the bet
	if (bet) useSharedRoundStore.getState().setBet(bet); // multi: the shared round arrives by push
}

/**
 * Multi mode: takes one push of the shared round. A new betting phase empties the arena; once the outcome is known
 * the dice replay on the local clock (a player who didn't bet watches them too); a "settled" push fills in the
 * payout and refreshes the balance, which the server has already paid.
 */
export function applyRoundMessage(message: RoundMessage, receivedAt = Date.now()): void {
	const shared = useSharedRoundStore.getState();
	shared.apply(message, receivedAt);
	const { round: snapshot, bet } = message;
	const rounds = useRoundStore.getState();

	if (snapshot.phase === "betting") {
		if (rounds.round) rounds.clearRound();
		shared.setPlayingId(null);
		return;
	}

	const replay = toReplay(snapshot, bet, useSharedRoundStore.getState().clockOffset);
	if (replay && shared.playingId !== snapshot.roundId) {
		rounds.startRound(replay.round, replay.startedAt);
		shared.setPlayingId(snapshot.roundId);
	} else if (bet && shared.playingId === snapshot.roundId) {
		rounds.patchRound({ betId: bet.id, colour: bet.colour, stake: bet.stake, payout: bet.payout });
	}
	if (message.type === "settled") syncBalance().catch(console.error);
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
