import { create } from "zustand";

import type { Bet, RoundMessage, RoundSnapshot } from "@type/api";

// The authoritative shared round the client is presenting, mirrored from the server
// (docs/ARCHITECTURE.md §9, §12, §18). Everything here arrives verbatim over the websocket (or the boot-time
// getCurrent()); no action derives any of it locally. The client never rolls an outcome, never computes a payout
// and holds no odds — the presentation state machine is a separate thing that reads from here.
interface RoundStore {
	/** The latest snapshot of the current round; null until the first server message. */
	round: RoundSnapshot | null;
	/** The player's own bet on that round, as the server holds it. */
	bet: Bet | null;
	/** Server clock minus local clock, ms, from the last message — add it to Date.now() to get server time. */
	clockOffset: number;
	/** Whether the round socket is currently open. */
	connected: boolean;
	/** Take the server's latest word on the round and the caller's bet. */
	applyRound: (round: RoundSnapshot, bet: Bet | null, receivedAt?: number) => void;
	/** Take a websocket push. */
	applyMessage: (message: RoundMessage, receivedAt?: number) => void;
	/** Replace only the bet — e.g. the response to placing one. */
	setBet: (bet: Bet | null) => void;
	setConnected: (connected: boolean) => void;
	clearRound: () => void;
}

export const useRoundStore = create<RoundStore>((set, get) => ({
	round: null,
	bet: null,
	clockOffset: 0,
	connected: false,
	applyRound: (round, bet, receivedAt = Date.now()) => {
		// The "settled" push leaves out the keyframes the client already holds from "playing" — keep them.
		const previous = get().round;
		const playback = round.playback ?? (previous?.roundId === round.roundId ? previous.playback : undefined);
		set({
			round: playback ? { ...round, playback } : round,
			bet,
			clockOffset: round.serverTime - receivedAt
		});
	},
	applyMessage: (message, receivedAt) => get().applyRound(message.round, message.bet, receivedAt),
	setBet: bet => set({ bet }),
	setConnected: connected => set({ connected }),
	clearRound: () => set({ round: null, bet: null })
}));

/** Server time now, in ms, corrected for the offset between the server's clock and this one. */
export const serverNow = () => Date.now() + useRoundStore.getState().clockOffset;
