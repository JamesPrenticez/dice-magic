import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { useBalanceStore } from "@stores/balanceStore";
import { useRoundStore } from "@stores/roundStore";
import type { ReplayRound } from "@type/api";
import { makeDice, makeDiceRound, makePlayed } from "@utils/roundFixtures";

import { ReplayOverlay } from "./ReplayOverlay";

const getReplay = vi.hoisted(() => vi.fn());
vi.mock("@api", () => ({ getReplay }));
vi.mock("@hooks/useNow", () => ({ useNow: () => 1_000 }));

const dice = makeDiceRound({ winners: ["green"], duration: 4, dice: makeDice() });
const dealt = makePlayed({ simId: 12, colour: "green", stake: "2.50", payout: "9.50", active: false, dice });
const fetched: ReplayRound = { ...dealt, costMultiplier: 1, payoutMultiplier: 3.8 };

beforeEach(() => {
	getReplay.mockReset().mockResolvedValue(fetched);
	useBalanceStore.setState({ balance: "100.00", currency: "EUR" });
	useRoundStore.setState({ round: dealt, finished: true });
});

it("replays the last round by its simulation id, colour and stake, in the player's currency", async () => {
	render(<ReplayOverlay onClose={() => {}} />);

	expect(await screen.findByRole("button", { name: "Play" })).toBeInTheDocument();
	expect(getReplay).toHaveBeenCalledWith({
		game: "dice-magic",
		version: "1",
		mode: "green",
		event: "12",
		amount: 2_500_000,
		currency: "EUR"
	});
	expect(screen.getByText("Real cost").nextElementSibling).toHaveTextContent("€2.50");
});

it("puts the live round aside, emptying the arena for the replay", () => {
	render(<ReplayOverlay onClose={() => {}} />);
	expect(useRoundStore.getState().round).toBeNull();
});

it("puts the round back exactly as it was when it closes, however far the replay got", async () => {
	const onClose = vi.fn();
	const { unmount } = render(<ReplayOverlay onClose={onClose} />);
	fireEvent.click(await screen.findByRole("button", { name: "Play" }));
	expect(useRoundStore.getState().round).not.toBe(dealt); // the replay is playing

	fireEvent.click(screen.getByRole("button", { name: "Close" }));
	expect(onClose).toHaveBeenCalledOnce();
	unmount();

	expect(useRoundStore.getState().round).toBe(dealt);
	expect(useRoundStore.getState().finished).toBe(true);
});

it("closes itself when the round has nothing to name, instead of stranding the player", () => {
	useRoundStore.setState({ round: makePlayed({ simId: undefined }), finished: true });
	const onClose = vi.fn();
	render(<ReplayOverlay onClose={onClose} />);

	expect(onClose).toHaveBeenCalled();
	expect(getReplay).not.toHaveBeenCalled();
});
