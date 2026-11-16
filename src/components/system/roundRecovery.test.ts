import { beforeEach, expect, it, vi } from "vitest";

import { useBalanceStore } from "@stores/balanceStore";
import { useRoundStore } from "@stores/roundStore";
import { makeBet, makeRound } from "@utils/roundFixtures";

import { recoverFromServer } from "./roundRecovery";

const api = vi.hoisted(() => ({ getCurrent: vi.fn() }));
vi.mock("@api", () => api);

beforeEach(() => {
	vi.resetAllMocks();
	useBalanceStore.setState({ balance: null, currency: null });
	useRoundStore.setState({ round: null, bet: null });
});

it("mirrors the balance, the current round and the player's bet from a boot response", async () => {
	const round = makeRound({ phase: "playing" });
	const bet = makeBet();

	await recoverFromServer({ balance: "990.00", currency: "USD", round, bet });

	expect(useBalanceStore.getState()).toMatchObject({ balance: "990.00", currency: "USD" });
	expect(useRoundStore.getState().round).toBe(round);
	expect(useRoundStore.getState().bet).toBe(bet);
	expect(api.getCurrent).not.toHaveBeenCalled();
});

it("fetches its own state on a bare resync", async () => {
	api.getCurrent.mockResolvedValue({ balance: "5.00", currency: "EUR", round: makeRound(), bet: null });

	await recoverFromServer();

	expect(api.getCurrent).toHaveBeenCalledOnce();
	expect(useBalanceStore.getState()).toMatchObject({ balance: "5.00", currency: "EUR" });
	expect(useRoundStore.getState().bet).toBeNull();
});
