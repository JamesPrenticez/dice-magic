import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useBalanceStore } from "@stores/balanceStore";
import { useGameStore } from "@stores/gameStore";
import { useRoundStore } from "@stores/roundStore";
import { ANNOUNCE_MS } from "@utils/playback";
import { makeDiceRound, makeRound } from "@utils/roundFixtures";

import { StoreSync } from "./StoreSync";

const api = vi.hoisted(() => ({ setOnSessionExpired: vi.fn(), endRound: vi.fn() }));
vi.mock("@api", () => api);

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
	vi.resetAllMocks();
	api.endRound.mockResolvedValue({ balance: "1003.80", currency: "USD" });
	useGameStore.setState({ phase: "loading" });
	useRoundStore.setState({ round: null, finished: false });
	useBalanceStore.setState({ balance: null, currency: null });
});

afterEach(() => vi.useRealTimers());

const advance = (ms: number) =>
	act(async () => {
		await vi.advanceTimersByTimeAsync(ms);
	});

it("resets the phase to loading when the API layer reports the session expired", () => {
	useGameStore.setState({ phase: "game" });
	render(<StoreSync />);

	const onExpired = api.setOnSessionExpired.mock.calls[0][0] as () => void;
	onExpired();

	expect(useGameStore.getState().phase).toBe("loading");
});

it("settles the round when its replay ends, not before", async () => {
	render(<StoreSync />);
	act(() => useRoundStore.getState().startRound(makeRound({ dice: makeDiceRound({ duration: 4 }) })));

	await advance(ANNOUNCE_MS + 3_900);
	expect(api.endRound).not.toHaveBeenCalled();

	await advance(200);
	expect(api.endRound).toHaveBeenCalledOnce();
	expect(useBalanceStore.getState().balance).toBe("1003.80");
	expect(useRoundStore.getState().finished).toBe(true);
});

it("settles a resumed round straight away if its replay would already be over", async () => {
	render(<StoreSync />);
	act(() =>
		useRoundStore.getState().startRound(makeRound({ dice: makeDiceRound({ duration: 1 }) }), Date.now() - 60_000)
	);

	await advance(0);

	expect(api.endRound).toHaveBeenCalledOnce();
});

it("does not settle twice once finished", async () => {
	render(<StoreSync />);
	act(() => useRoundStore.getState().startRound(makeRound({ dice: makeDiceRound({ duration: 1 }) })));

	await advance(ANNOUNCE_MS + 1_500);
	await advance(10_000);

	expect(api.endRound).toHaveBeenCalledOnce();
});
