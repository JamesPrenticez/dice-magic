import { beforeEach, expect, it, vi } from "vitest";

import { useBalanceStore } from "@stores/balanceStore";

import { addDevFunds, forceRound, resetDevBalance, resetDevSession } from "./debugController";

const api = vi.hoisted(() => ({
	addFunds: vi.fn(),
	forceOutcome: vi.fn(),
	getBalance: vi.fn(),
	resetBalance: vi.fn(),
	resetSession: vi.fn()
}));
vi.mock("@api", () => api);

beforeEach(() => {
	vi.resetAllMocks();
	useBalanceStore.setState({ balance: null, currency: null });
});

it("forceRound pins a winning colour, a bonus, or both, and two empty ones clear the pin", async () => {
	await forceRound("purple", "");
	expect(api.forceOutcome).toHaveBeenLastCalledWith({ winner: "purple" });

	await forceRound("", "max");
	expect(api.forceOutcome).toHaveBeenLastCalledWith({ bonus: "max" });

	await forceRound("red", "twenty");
	expect(api.forceOutcome).toHaveBeenLastCalledWith({ winner: "red", bonus: "twenty" });

	await forceRound("", "");
	expect(api.forceOutcome).toHaveBeenLastCalledWith({});
});

it("addDevFunds credits the wallet and shows the balance the server reports", async () => {
	api.addFunds.mockResolvedValue({ balance: "1100.00", currency: "USD" });

	await addDevFunds("100.00");

	expect(api.addFunds).toHaveBeenCalledWith("100.00");
	expect(useBalanceStore.getState()).toMatchObject({ balance: "1100.00", currency: "USD" });
});

it("addDevFunds leaves the shown balance alone when the server refuses", async () => {
	useBalanceStore.setState({ balance: "5.00", currency: "USD" });
	api.addFunds.mockRejectedValue(new Error("invalid_debug_request"));

	await expect(addDevFunds("-1")).rejects.toThrow("invalid_debug_request");

	expect(useBalanceStore.getState().balance).toBe("5.00");
});

it("resetDevBalance resets the wallet, then shows the server's balance", async () => {
	api.getBalance.mockResolvedValue({ balance: "1000.00", currency: "USD" });

	await resetDevBalance();

	expect(api.resetBalance).toHaveBeenCalledOnce();
	expect(useBalanceStore.getState()).toMatchObject({ balance: "1000.00", currency: "USD" });
});

it("resetDevSession drops the server session", async () => {
	await resetDevSession();

	expect(api.resetSession).toHaveBeenCalledOnce();
});
