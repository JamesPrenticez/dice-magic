import { create } from "zustand";

import type { StartMessage } from "@type/api";

// The bet being composed before a round. The stake is integer cents so it stays
// exact — it becomes the wire's decimal string only in `toWireStart` (money is
// always a decimal string on the wire). Client-side only: the server validates
// the real stake and rolls the round. A game adds its other bet choices here
// (and to `StartMessage`).

/** Selectable stake, in cents (server limits: 0.10–500.00). */
export const CHIP_VALUES = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];

interface BetStore {
	/** Stake for the next round, in cents. */
	chip: number;
	setChip: (chip: number) => void;
}

export const useBetStore = create<BetStore>(set => ({
	chip: 100,
	setChip: chip => set({ chip })
}));

/** The composed bet in the shape `api.startRound` takes. */
export function toWireStart({ chip }: Pick<BetStore, "chip">): StartMessage {
	return { stake: (chip / 100).toFixed(2) };
}
