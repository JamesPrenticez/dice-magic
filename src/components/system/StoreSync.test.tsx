import { render } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { useBalanceStore } from "@stores/balanceStore";
import { useGameStore } from "@stores/gameStore";
import { useRoundStore } from "@stores/roundStore";
import { makeBet, makeMessage, makeRound } from "@utils/roundFixtures";

import { StoreSync } from "./StoreSync";

type Handlers = { onMessage: (m: ReturnType<typeof makeMessage>) => void; onStatus: (c: boolean) => void };

const api = vi.hoisted(() => ({
	connectRounds: vi.fn(),
	setOnSessionExpired: vi.fn(),
	getBalance: vi.fn()
}));
vi.mock("@api", () => api);

const close = vi.fn();
let handlers: Handlers;

beforeEach(() => {
	vi.resetAllMocks();
	api.connectRounds.mockImplementation((h: Handlers) => {
		handlers = h;
		return close;
	});
	api.getBalance.mockResolvedValue({ balance: "1028.00", currency: "USD" });
	useGameStore.setState({ phase: "loading" });
	useRoundStore.setState({ round: null, bet: null, connected: false });
	useBalanceStore.setState({ balance: null, currency: null });
});

it("resets the phase to loading when the API layer reports the session expired", () => {
	useGameStore.setState({ phase: "game" });
	render(<StoreSync />);

	const onExpired = api.setOnSessionExpired.mock.calls[0][0] as () => void;
	onExpired();

	expect(useGameStore.getState().phase).toBe("loading");
});

it("opens no round socket until the game is up", () => {
	render(<StoreSync />);
	expect(api.connectRounds).not.toHaveBeenCalled();
});

it("mirrors every pushed round and bet into the round store", () => {
	useGameStore.setState({ phase: "game" });
	render(<StoreSync />);

	const bet = makeBet();
	handlers.onMessage(makeMessage({ round: makeRound({ phase: "playing" }), bet }));

	expect(useRoundStore.getState().round?.phase).toBe("playing");
	expect(useRoundStore.getState().bet).toBe(bet);
});

it("re-reads the balance when a round settles, but not for other pushes", async () => {
	useGameStore.setState({ phase: "game" });
	render(<StoreSync />);

	handlers.onMessage(makeMessage({ type: "state" }));
	expect(api.getBalance).not.toHaveBeenCalled();

	handlers.onMessage(makeMessage({ type: "settled", round: makeRound({ phase: "results" }) }));
	await vi.waitFor(() => expect(useBalanceStore.getState().balance).toBe("1028.00"));
});

it("tracks the socket status, and closes it when the game goes away", () => {
	useGameStore.setState({ phase: "game" });
	const { unmount } = render(<StoreSync />);

	handlers.onStatus(true);
	expect(useRoundStore.getState().connected).toBe(true);

	unmount();
	expect(close).toHaveBeenCalledOnce();
	expect(useRoundStore.getState().connected).toBe(false);
});
