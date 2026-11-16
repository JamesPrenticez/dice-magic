// Test-only builders for the shapes a dealt round produces. Shared by the store, controller and component tests so
// each one states only what it cares about.

import type { DiceResult, DiceRound, Round } from "@type/api";
import type { Bet, RoundSnapshot } from "@type/multiplayer";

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

/** A shared-round snapshot (multi mode). Pass `outcome: true` for one whose dice are known and replayable. */
export const makeSnapshot = (overrides: Partial<RoundSnapshot> = {}, { outcome = false } = {}): RoundSnapshot => ({
	roundId: "r1",
	number: 7,
	phase: "betting",
	serverTime: 10_000,
	deadline: 15_000,
	serverSeedHash: "h",
	clientSeed: "c",
	nonce: 7,
	...(outcome && {
		phase: "playing" as const,
		outcome: { ...makeDiceRound(), throws: [], dice: makeDice() },
		playback: { keyframeHz: 30, keyframes: [], thrownAt: [0, 1, 2, 3], duration: 4 },
		playbackStartsAt: 12_000
	}),
	...overrides
});

export const makeBet = (overrides: Partial<Bet> = {}): Bet => ({
	id: "bet1",
	roundId: "r1",
	colour: "red",
	stake: "1.00",
	status: "open",
	potentialPayout: "3.80",
	...overrides
});
