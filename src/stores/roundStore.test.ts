import { beforeEach, expect, it } from "vitest";

import { makeBet, makeMessage, makePlayback, makeRound } from "@utils/roundFixtures";

import { serverNow, useRoundStore } from "./roundStore";

beforeEach(() => {
	useRoundStore.setState({ round: null, bet: null, clockOffset: 0, connected: false });
});

it("starts empty — nothing to present until the server sends a round", () => {
	expect(useRoundStore.getState().round).toBeNull();
	expect(useRoundStore.getState().bet).toBeNull();
});

it("applyRound mirrors the server's round and bet verbatim", () => {
	const round = makeRound();
	const bet = makeBet();
	useRoundStore.getState().applyRound(round, bet, 1_000_000);
	expect(useRoundStore.getState().round).toBe(round);
	expect(useRoundStore.getState().bet).toBe(bet);
});

it("applyRound records the offset between the server's clock and ours", () => {
	useRoundStore.getState().applyRound(makeRound({ serverTime: 1_005_000 }), null, 1_000_000);
	expect(useRoundStore.getState().clockOffset).toBe(5_000);
});

it("serverNow adds that offset to the local clock", () => {
	useRoundStore.setState({ clockOffset: 2_000 });
	const before = Date.now();
	expect(serverNow()).toBeGreaterThanOrEqual(before + 2_000);
});

it("applyMessage replaces the round wholesale between phases", () => {
	useRoundStore.getState().applyMessage(makeMessage({ round: makeRound({ phase: "betting" }) }));
	const next = makeRound({ phase: "playing", roundId: "r1" });
	useRoundStore.getState().applyMessage(makeMessage({ round: next }));
	expect(useRoundStore.getState().round?.phase).toBe("playing");
});

it("keeps the playback it already holds when the settled push leaves it out", () => {
	const playback = makePlayback();
	useRoundStore.getState().applyRound(makeRound({ phase: "playing", playback }), null);
	useRoundStore.getState().applyMessage(makeMessage({ type: "settled", round: makeRound({ phase: "results" }) }));
	expect(useRoundStore.getState().round?.playback).toBe(playback);
});

it("does not carry one round's playback into the next round", () => {
	useRoundStore.getState().applyRound(makeRound({ roundId: "r1", phase: "playing", playback: makePlayback() }), null);
	useRoundStore.getState().applyRound(makeRound({ roundId: "r2", phase: "betting" }), null);
	expect(useRoundStore.getState().round?.playback).toBeUndefined();
});

it("setBet replaces only the bet", () => {
	useRoundStore.getState().applyRound(makeRound(), null);
	const bet = makeBet({ colour: "blue" });
	useRoundStore.getState().setBet(bet);
	expect(useRoundStore.getState().bet).toBe(bet);
	expect(useRoundStore.getState().round?.roundId).toBe("r1");
});

it("tracks whether the socket is connected", () => {
	useRoundStore.getState().setConnected(true);
	expect(useRoundStore.getState().connected).toBe(true);
});

it("clearRound drops back to no round and no bet", () => {
	useRoundStore.getState().applyRound(makeRound(), makeBet());
	useRoundStore.getState().clearRound();
	expect(useRoundStore.getState().round).toBeNull();
	expect(useRoundStore.getState().bet).toBeNull();
});
