import { create } from "zustand";

import type { Round } from "@type/api";
import type { PlayedRound } from "@utils/playback";

// The round the player is watching (docs/ARCHITECTURE.md §9, §12, §18): the book the server dealt for their bet,
// plus when its replay started on the local clock. Everything in `round` arrives verbatim from the server — no
// action derives any of it locally. The client never rolls an outcome, never computes a payout and holds no odds.
interface RoundStore {
	/** The round being replayed (or just finished); null until the first bet, or after a reload with nothing to resume. */
	round: PlayedRound | null;
	/** The replay is over and the server has paid the round, so the next bet may go in. */
	finished: boolean;
	/** Start replaying a round the server dealt. */
	startRound: (round: Round, startedAt?: number, announceMs?: number) => void;
	/** The replay ended and the server settled the round. */
	finishRound: () => void;
	/** Fill in fields that arrive after the replay started (a shared round's payout once it settles). */
	patchRound: (patch: Partial<Round>) => void;
	clearRound: () => void;
}

export const useRoundStore = create<RoundStore>(set => ({
	round: null,
	finished: false,
	startRound: (round, startedAt = Date.now(), announceMs) =>
		set({ round: { ...round, startedAt, announceMs }, finished: false }),
	finishRound: () => set({ finished: true }),
	patchRound: patch => set(s => (s.round ? { round: { ...s.round, ...patch } } : s)),
	clearRound: () => set({ round: null, finished: false })
}));
