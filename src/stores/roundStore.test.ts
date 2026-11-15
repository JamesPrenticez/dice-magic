import { beforeEach, expect, it } from "vitest";

import { type RoundSnapshot, useRoundStore } from "./roundStore";

const OPEN: RoundSnapshot = {
	roundId: "r1",
	status: "open",
	stake: "1.00",
	outcome: { multiplier: "0.50" },
	payout: { total: "0.50", wagered: "1.00", net: "-0.50" }
};

beforeEach(() => {
	useRoundStore.setState({ round: null });
});

it("starts empty — nothing to present until the server opens a round", () => {
	expect(useRoundStore.getState().round).toBeNull();
});

it("setRound mirrors the server's round verbatim", () => {
	useRoundStore.getState().setRound(OPEN);
	expect(useRoundStore.getState().round).toBe(OPEN);
});

it("setRound replaces wholesale — start then settle, no merge", () => {
	useRoundStore.getState().setRound(OPEN);
	const settled = { ...OPEN, status: "completed" as const };
	useRoundStore.getState().setRound(settled);
	expect(useRoundStore.getState().round).toBe(settled);
});

it("clearRound drops back to no active round", () => {
	useRoundStore.getState().setRound(OPEN);
	useRoundStore.getState().clearRound();
	expect(useRoundStore.getState().round).toBeNull();
});
