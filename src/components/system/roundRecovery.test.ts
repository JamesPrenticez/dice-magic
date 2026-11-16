import { beforeEach, expect, it, vi } from "vitest";

import { useBalanceStore } from "@stores/balanceStore";
import { useRoundStore } from "@stores/roundStore";
import { makeRound } from "@utils/roundFixtures";

import { recoverFromServer } from "./roundRecovery";

const api = vi.hoisted(() => ({ getCurrent: vi.fn() }));
vi.mock("@api", () => api);

beforeEach(() => {
	vi.resetAllMocks();
	useBalanceStore.setState({ balance: null, currency: null });
	useRoundStore.setState({ round: null, finished: false });
});

it("shows the balance and replays the round the server still holds", async () => {
	const round = makeRound({ betId: "resume-me" });

	await recoverFromServer({ balance: "990.00", currency: "USD", round });

	expect(useBalanceStore.getState()).toMatchObject({ balance: "990.00", currency: "USD" });
	expect(useRoundStore.getState().round).toMatchObject({ betId: "resume-me" });
	expect(useRoundStore.getState().finished).toBe(false);
	expect(api.getCurrent).not.toHaveBeenCalled();
});

it("fetches its own state on a bare resync, and clears the round when there is nothing to resume", async () => {
	useRoundStore.getState().startRound(makeRound());
	api.getCurrent.mockResolvedValue({ balance: "5.00", currency: "EUR", round: null });

	await recoverFromServer();

	expect(api.getCurrent).toHaveBeenCalledOnce();
	expect(useBalanceStore.getState()).toMatchObject({ balance: "5.00", currency: "EUR" });
	expect(useRoundStore.getState().round).toBeNull();
});
