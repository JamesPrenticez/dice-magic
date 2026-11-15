import { create } from "zustand";

import type { Outcome, PayoutResult, RoundStatus } from "@type/api";

// The authoritative round the client is presenting, mirrored from the server
// (docs/ARCHITECTURE.md §9, §12, §18). Every field arrives verbatim in a server
// response — startRound() / completeRound(), or getRound() when resuming. Like
// balanceStore, there is no action that derives any of this locally: the client
// never rolls an outcome, never computes a payout or balance, and the
// presentation state machine is a separate thing that reads from here.
// `metadata.balance` on a round response is not the balance — the post-round
// figure reaches the client through balanceStore (getBalance() after settle).
export interface RoundSnapshot {
	roundId: string;
	/** The server's word — "open" after start, "completed" after settle. */
	status: RoundStatus;
	/** The stake the round took, as the server locked it. */
	stake: string;
	outcome: Outcome;
	payout: PayoutResult;
}

interface RoundStore {
	/** null between rounds — nothing to present until the server opens one. */
	round: RoundSnapshot | null;
	/** Replace the mirrored round wholesale with the server's latest word. */
	setRound: (round: RoundSnapshot) => void;
	/** Back to no active round — returning to betting after the payout. */
	clearRound: () => void;
}

export const useRoundStore = create<RoundStore>(set => ({
	round: null,
	setRound: round => set({ round }),
	clearRound: () => set({ round: null })
}));
