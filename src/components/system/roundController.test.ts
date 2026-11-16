import { beforeEach, expect, it, vi } from "vitest";

import { useBalanceStore } from "@stores/balanceStore";
import { useBetStore } from "@stores/betStore";
import { useRoundStore } from "@stores/roundStore";
import { makeBet } from "@utils/roundFixtures";

import { placeBet } from "./roundController";

const api = vi.hoisted(() => ({ placeBet: vi.fn(), getBalance: vi.fn() }));
vi.mock("@api", () => api);

beforeEach(() => {
	vi.resetAllMocks();
	useRoundStore.setState({ round: null, bet: null });
	useBetStore.setState({ chip: 100, colour: "green" });
	useBalanceStore.setState({ balance: null, currency: null });
	api.getBalance.mockResolvedValue({ balance: "999.00", currency: "USD" });
});

it("places the composed bet, mirrors the server's bet and shows the server's balance", async () => {
	const bet = makeBet({ colour: "green" });
	api.placeBet.mockResolvedValue({ roundId: "r1", bet, metadata: { balance: "0" } });

	await placeBet();

	expect(api.placeBet).toHaveBeenCalledWith({ stake: "1.00", colour: "green" });
	expect(useRoundStore.getState().bet).toBe(bet);
	expect(useBalanceStore.getState().balance).toBe("999.00");
});

it("does nothing until a colour is picked", async () => {
	useBetStore.setState({ colour: null });

	await placeBet();

	expect(api.placeBet).not.toHaveBeenCalled();
	expect(useRoundStore.getState().bet).toBeNull();
});

it("leaves the bet and balance alone when the server refuses it", async () => {
	api.placeBet.mockRejectedValue(new Error("betting_closed"));

	await expect(placeBet()).rejects.toThrow("betting_closed");

	expect(useRoundStore.getState().bet).toBeNull();
	expect(api.getBalance).not.toHaveBeenCalled();
});
