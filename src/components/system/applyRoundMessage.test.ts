import { beforeEach, expect, it, vi } from "vitest";

import { useRoundStore } from "@stores/roundStore";
import { useSharedRoundStore } from "@stores/sharedRoundStore";
import { makeBet, makeRound, makeSnapshot } from "@utils/roundFixtures";

import { applyRoundMessage } from "./roundController";

const api = vi.hoisted(() => ({ placeBet: vi.fn(), getBalance: vi.fn(), endRound: vi.fn() }));
vi.mock("@api", () => api);

beforeEach(() => {
	vi.resetAllMocks();
	api.getBalance.mockResolvedValue({ balance: "5.00", currency: "USD" });
	useRoundStore.setState({ round: null, finished: false });
	useSharedRoundStore.setState({ round: null, bet: null, clockOffset: 0, playingId: null });
});

it("mirrors the betting phase and its clock without putting any dice in the arena", () => {
	applyRoundMessage({ type: "state", round: makeSnapshot(), bet: null }, 9_000);

	expect(useSharedRoundStore.getState()).toMatchObject({ clockOffset: 1_000, bet: null });
	expect(useSharedRoundStore.getState().round?.phase).toBe("betting");
	expect(useRoundStore.getState().round).toBeNull();
});

it("replays the dice for a player who did not bet", () => {
	applyRoundMessage({ type: "state", round: makeSnapshot({}, { outcome: true }), bet: null });

	const { round } = useRoundStore.getState();
	expect(round).not.toBeNull();
	expect(round?.colour).toBeUndefined();
});

it("does not restart a replay on a repeat push of the same round", () => {
	const message = { type: "state" as const, round: makeSnapshot({}, { outcome: true }), bet: null };
	applyRoundMessage(message);
	const first = useRoundStore.getState().round;
	applyRoundMessage(message);
	expect(useRoundStore.getState().round).toBe(first);
});

it("fills in the payout and refreshes the balance when the round settles", () => {
	const playing = makeSnapshot({}, { outcome: true });
	applyRoundMessage({ type: "state", round: playing, bet: makeBet() });
	const { playback: _omitted, ...settled } = { ...playing, phase: "results" as const };

	applyRoundMessage({ type: "settled", round: settled, bet: makeBet({ status: "won", payout: "3.80" }) });

	expect(useRoundStore.getState().round).toMatchObject({ payout: "3.80", colour: "red" });
	expect(api.getBalance).toHaveBeenCalled();
});

it("empties the arena when the next betting phase opens", () => {
	useRoundStore.getState().startRound(makeRound());
	useSharedRoundStore.setState({ playingId: "r1" });

	applyRoundMessage({ type: "state", round: makeSnapshot({ roundId: "r2", number: 8 }), bet: null });

	expect(useRoundStore.getState().round).toBeNull();
	expect(useSharedRoundStore.getState().playingId).toBeNull();
});
