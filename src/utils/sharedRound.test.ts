import { expect, it } from "vitest";

import { ANNOUNCE_MS } from "./playback";
import { makeBet, makeSnapshot } from "./roundFixtures";
import { toReplay } from "./sharedRound";

it("has nothing to replay until the outcome is known", () => {
	expect(toReplay(makeSnapshot(), null, 0)).toBeNull();
});

it("starts the replay on the local clock, ahead of the server's dice start by the announcement", () => {
	// The server's clock is 500 ms ahead of ours; the dice move at server 12_000.
	const replay = toReplay(makeSnapshot({}, { outcome: true }), null, 500);
	expect(replay?.startedAt).toBe(12_000 - 500 - ANNOUNCE_MS);
});

it("flattens the outcome and playback into the round the scene replays", () => {
	const { round } = toReplay(makeSnapshot({}, { outcome: true }), makeBet({ payout: "3.80" }), 0)!;
	expect(round).toMatchObject({ betId: "bet1", colour: "red", stake: "1.00", payout: "3.80", active: false });
	expect(round.dice).toMatchObject({ keyframeHz: 30, duration: 4, winners: ["red"] });
	expect(round.dice).not.toHaveProperty("throws");
});

it("replays the dice for a spectator, with no bet fields", () => {
	const { round } = toReplay(makeSnapshot({}, { outcome: true }), null, 0)!;
	expect(round.colour).toBeUndefined();
	expect(round.dice.order).toHaveLength(4);
});
