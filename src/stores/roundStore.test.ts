import { beforeEach, expect, it, vi } from "vitest";

import { makeRound } from "@utils/roundFixtures";

import { useRoundStore } from "./roundStore";

beforeEach(() => {
	useRoundStore.setState({ round: null, finished: false });
	vi.restoreAllMocks();
});

it("starts empty", () => {
	expect(useRoundStore.getState()).toMatchObject({ round: null, finished: false });
});

it("starts a round on the local clock, unfinished", () => {
	vi.spyOn(Date, "now").mockReturnValue(5_000);
	const round = makeRound({ betId: "b9" });

	useRoundStore.getState().startRound(round);

	expect(useRoundStore.getState().round).toMatchObject({ betId: "b9", startedAt: 5_000 });
	expect(useRoundStore.getState().finished).toBe(false);
});

it("a new round is unfinished even after the last one finished", () => {
	useRoundStore.getState().startRound(makeRound());
	useRoundStore.getState().finishRound();
	expect(useRoundStore.getState().finished).toBe(true);

	useRoundStore.getState().startRound(makeRound({ betId: "b2" }), 1);

	expect(useRoundStore.getState().finished).toBe(false);
});

it("clears the round", () => {
	useRoundStore.getState().startRound(makeRound());
	useRoundStore.getState().clearRound();
	expect(useRoundStore.getState()).toMatchObject({ round: null, finished: false });
});
