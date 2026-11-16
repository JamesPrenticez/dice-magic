// Test-only builders for the shapes a dealt round produces. Shared by the store, controller and component tests so
// each one states only what it cares about.

import type { DiceResult, DiceRound, Round } from "@type/api";

import type { PlayedRound } from "./playback";

export const makeDiceRound = (overrides: Partial<DiceRound> = {}): DiceRound => ({
	version: "physics-v1",
	order: ["red", "green", "blue", "purple"],
	dice: [],
	winners: ["red"],
	keyframeHz: 30,
	keyframes: [],
	thrownAt: [0, 1.2, 2.4, 3.6],
	duration: 4,
	...overrides
});

/** One scored die per colour; `eliminated` colours get no score. */
export const makeDice = (eliminated: string[] = []): DiceResult[] =>
	(["red", "green", "blue", "purple"] as const).map(colour => ({
		colour,
		face: 10,
		distance: 2.5,
		eliminated: eliminated.includes(colour),
		score: eliminated.includes(colour) ? null : 7.5,
		position: [0, 0, 0],
		orientation: [1, 0, 0, 0]
	}));

export const makeRound = (overrides: Partial<Round> = {}): Round => ({
	betId: "b1",
	colour: "red",
	stake: "1.00",
	payout: "3.80",
	active: true,
	dice: makeDiceRound(),
	...overrides
});

export const makePlayed = (overrides: Partial<PlayedRound> = {}): PlayedRound => ({
	...makeRound(),
	startedAt: 1_000,
	...overrides
});
