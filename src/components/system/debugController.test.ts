import { beforeEach, expect, it, vi } from "vitest";

import { useBalanceStore } from "@stores/balanceStore";

import { forceMultiplier, resetDevBalance, resetDevSession } from "./debugController";

const api = vi.hoisted(() => ({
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

it("forceMultiplier pins the multiplier, and an empty one clears the pin", async () => {
	await forceMultiplier("10.00");
	expect(api.forceOutcome).toHaveBeenLastCalledWith({ multiplier: "10.00" });

	await forceMultiplier("");
	expect(api.forceOutcome).toHaveBeenLastCalledWith({});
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
