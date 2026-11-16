import { create } from "zustand";

import type { Colour, StartMessage } from "@type/api";

// The bet being composed before betting closes: which colour and how much. The stake is integer cents so it
// stays exact — it becomes the wire's decimal string only in `toWireStart` (money is always a decimal string on the
// wire). Client-side only: the server validates the real stake and settles the bet.

/** Selectable stake, in cents (server limits: 0.10–500.00). */
export const CHIP_VALUES = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];

interface BetStore {
	/** Stake for the next bet, in cents. */
	chip: number;
	setChip: (chip: number) => void;
	/** The colour picked, or null until the player picks one. */
	colour: Colour | null;
	setColour: (colour: Colour | null) => void;
}

export const useBetStore = create<BetStore>(set => ({
	chip: 100,
	setChip: chip => set({ chip }),
	colour: null,
	setColour: colour => set({ colour })
}));

/** The composed bet in the shape `api.placeBet` takes, or null while no colour is picked. */
export function toWireStart({ chip, colour }: Pick<BetStore, "chip" | "colour">): StartMessage | null {
	return colour ? { stake: (chip / 100).toFixed(2), colour } : null;
}
