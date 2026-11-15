import { create } from "zustand";

import { GAME_ID } from "@constants/config";

// The coarse client phase machine (docs/ARCHITECTURE.md §18). "game" is an umbrella for
// everything after the loading screen — a game adds its own sub-states (betting, presenting, …).
export type GamePhase = "loading" | "tutorial" | "game";

const SKIP_TUTORIAL_KEY = `${GAME_ID}.skipTutorial`;

function readSkipTutorial(): boolean {
	try {
		return localStorage.getItem(SKIP_TUTORIAL_KEY) === "true";
	} catch {
		return false;
	}
}

interface GameStore {
	phase: GamePhase;
	setPhase: (phase: GamePhase) => void;
	skipTutorial: boolean;
	setSkipTutorial: (skip: boolean) => void;
}

export const useGameStore = create<GameStore>(set => ({
	phase: "loading",
	setPhase: phase => set({ phase }),
	skipTutorial: readSkipTutorial(),
	setSkipTutorial: skip => {
		try {
			localStorage.setItem(SKIP_TUTORIAL_KEY, String(skip));
		} catch {
			// Storage disabled (private mode): the toggle still works for this tab.
		}
		set({ skipTutorial: skip });
	}
}));
