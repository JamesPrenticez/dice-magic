import { beforeEach, expect, it, vi } from "vitest";

import { useBalanceStore } from "@stores/balanceStore";
import { useBetStore } from "@stores/betStore";
import { type RoundSnapshot, useRoundStore } from "@stores/roundStore";

import { closeRound, openRound } from "./roundController";

const api = vi.hoisted(() => ({ startRound: vi.fn(), completeRound: vi.fn(), getBalance: vi.fn() }));
vi.mock("@api", () => api);

const result = (net: string, total: string) => ({
	roundId: "r1",
	stake: "1.00",
	outcome: { multiplier: "2.00" },
	payout: { total, wagered: "1.00", net },
	metadata: { balance: "0" }
});

beforeEach(() => {
	vi.resetAllMocks();
	localStorage.clear();
	useRoundStore.setState({ round: null });
	useBetStore.setState({ chip: 100 });
	useBalanceStore.setState({ balance: null, currency: null });
	api.getBalance.mockResolvedValue({ balance: "999.00", currency: "USD" });
});

it("openRound starts the round at the composed stake, mirrors it as open and shows the server's balance", async () => {
	api.startRound.mockResolvedValue(result("1.00", "2.00"));

	await openRound();

	expect(api.startRound).toHaveBeenCalledWith({ stake: "1.00" });
	expect(useRoundStore.getState().round?.status).toBe("open");
	expect(useBalanceStore.getState().balance).toBe("999.00");
});

it("openRound resumes a round the server already has open instead of starting another", async () => {
	useRoundStore.setState({ round: { ...result("1.00", "2.00"), status: "open" } as RoundSnapshot });

	await openRound();

	expect(api.startRound).not.toHaveBeenCalled();
});

it("closeRound settles the open round and shows the balance with the payout paid in", async () => {
	useRoundStore.setState({ round: { ...result("1.00", "2.00"), status: "open" } as RoundSnapshot });
	api.completeRound.mockResolvedValue(result("1.00", "2.00"));
	api.getBalance.mockResolvedValue({ balance: "1001.00", currency: "USD" });

	await closeRound();

	expect(api.completeRound).toHaveBeenCalledWith("r1");
	expect(useRoundStore.getState().round?.status).toBe("completed");
	expect(useBalanceStore.getState().balance).toBe("1001.00");
});

it("closeRound does nothing when no round is open", async () => {
	await closeRound();

	expect(api.completeRound).not.toHaveBeenCalled();
});
