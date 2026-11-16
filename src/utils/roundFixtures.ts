// Test-only builders for the wire shapes the shared round produces. Shared by the store, controller and component
// tests so each one states only what it cares about.

import type { Bet, DiceOutcome, Playback, RoundMessage, RoundSnapshot } from "@type/api";

export const makeRound = (overrides: Partial<RoundSnapshot> = {}): RoundSnapshot => ({
	roundId: "r1",
	number: 1,
	phase: "betting",
	serverTime: 1_000_000,
	deadline: 1_010_000,
	serverSeedHash: "h".repeat(64),
	clientSeed: "dice-magic",
	nonce: 1,
	...overrides
});

export const makeBet = (overrides: Partial<Bet> = {}): Bet => ({
	id: "b1",
	roundId: "r1",
	colour: "red",
	stake: "1.00",
	status: "open",
	potentialPayout: "3.80",
	...overrides
});

export const makePlayback = (overrides: Partial<Playback> = {}): Playback => ({
	keyframeHz: 30,
	keyframes: [],
	thrownAt: [0, 1.2, 2.4, 3.6],
	duration: 4,
	...overrides
});

/** A minimal outcome with the given winners; the dice array is not filled in. */
export const makeOutcome = (winners: DiceOutcome["winners"] = ["red"]): DiceOutcome => ({
	version: "physics-v1",
	order: ["red", "green", "blue", "purple"],
	throws: [],
	dice: [],
	winners
});

export const makeMessage = (overrides: Partial<RoundMessage> = {}): RoundMessage => ({
	type: "state",
	round: makeRound(),
	bet: null,
	...overrides
});
