import { beforeEach, expect, it, vi } from "vitest";

import { useBalanceStore } from "@stores/balanceStore";
import { useBetStore } from "@stores/betStore";
import { useRoundStore } from "@stores/roundStore";
import { makeRound } from "@utils/roundFixtures";

import { placeBet, settleRound } from "./roundController";

const api = vi.hoisted(() => ({ placeBet: vi.fn(), getBalance: vi.fn(), endRound: vi.fn() }));
vi.mock("@api", () => api);

beforeEach(() => {
	vi.resetAllMocks();
	useRoundStore.setState({ round: null, finished: false });
	useBetStore.setState({ chip: 100, colour: "green" });
	useBalanceStore.setState({ balance: null, currency: null });
});

it("places the composed bet, shows the debited balance and starts replaying the dealt round", async () => {
	const round = makeRound({ colour: "green" });
	api.placeBet.mockResolvedValue({ balance: "999.00", currency: "USD", round });

	await placeBet();

	expect(api.placeBet).toHaveBeenCalledWith({ stake: "1.00", colour: "green" });
	expect(useBalanceStore.getState().balance).toBe("999.00");
	expect(useRoundStore.getState().round).toMatchObject({ betId: round.betId, colour: "green" });
	expect(useRoundStore.getState().finished).toBe(false);
});

it("does nothing until a colour is picked", async () => {
	useBetStore.setState({ colour: null });

	await placeBet();

	expect(api.placeBet).not.toHaveBeenCalled();
	expect(useRoundStore.getState().round).toBeNull();
});

it("does not bet again while the last round is still playing", async () => {
	useRoundStore.getState().startRound(makeRound());

	await placeBet();

	expect(api.placeBet).not.toHaveBeenCalled();
});

it("leaves the round and balance alone when the server refuses the bet", async () => {
	api.placeBet.mockRejectedValue(new Error("ERR_IPB"));

	await expect(placeBet()).rejects.toThrow("ERR_IPB");

	expect(useRoundStore.getState().round).toBeNull();
	expect(useBalanceStore.getState().balance).toBeNull();
});

it("ends a paying round, shows the paid balance and unlocks betting", async () => {
	useRoundStore.getState().startRound(makeRound({ active: true }));
	api.endRound.mockResolvedValue({ balance: "1003.80", currency: "USD" });

	await settleRound();

	expect(api.endRound).toHaveBeenCalledOnce();
	expect(useBalanceStore.getState().balance).toBe("1003.80");
	expect(useRoundStore.getState().finished).toBe(true);
});

it("does not call the server for a round that already paid nothing and closed", async () => {
	useRoundStore.getState().startRound(makeRound({ active: false, payout: "0.00" }));

	await settleRound();

	expect(api.endRound).not.toHaveBeenCalled();
	expect(useRoundStore.getState().finished).toBe(true);
});

it("stays locked if ending the round fails, so the player can reload to resume it", async () => {
	useRoundStore.getState().startRound(makeRound({ active: true }));
	api.endRound.mockRejectedValue(new Error("network"));

	await expect(settleRound()).rejects.toThrow("network");

	expect(useRoundStore.getState().finished).toBe(false);
});
