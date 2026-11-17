import { create } from "zustand";

import type { Bet, RoundMessage, RoundSnapshot } from "@type/multiplayer";

// The shared round's clock and the player's bet on it, mirrored from the multiplayer RGS (`multi` mode only;
// docs/ARCHITECTURE.md §9, §12). Everything arrives verbatim from the server — nothing is derived locally. The dice
// themselves live in roundStore, where the scene replays them whether or not the player bet.
interface SharedRoundStore {
	/** The latest snapshot of the current round; null until the first server message. */
	round: RoundSnapshot | null;
	/** The player's own bet on that round, as the server holds it. */
	bet: Bet | null;
	/** Server clock minus local clock, ms, from the last message — subtract it from a server time to get local time. */
	clockOffset: number;
	connected: boolean;
	/** The round whose dice roundStore is currently replaying, so a repeat push doesn't restart it. */
	playingId: string | null;
	apply: (message: RoundMessage, receivedAt?: number) => void;
	setBet: (bet: Bet | null) => void;
	setConnected: (connected: boolean) => void;
	setPlayingId: (id: string | null) => void;
}

export const useSharedRoundStore = create<SharedRoundStore>(set => ({
	round: null,
	bet: null,
	clockOffset: 0,
	connected: false,
	playingId: null,
	apply: ({ round, bet }, receivedAt = Date.now()) => set({ round, bet, clockOffset: round.serverTime - receivedAt }),
	setBet: bet => set({ bet }),
	setConnected: connected => set({ connected }),
	setPlayingId: playingId => set({ playingId })
}));
