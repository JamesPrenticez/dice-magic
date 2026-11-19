import { render, renderHook, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { useBettingLocked } from "@hooks/useBettingLocked";
import { useBalanceStore } from "@stores/balanceStore";
import { useRoundStore } from "@stores/roundStore";
import { useSharedRoundStore } from "@stores/sharedRoundStore";
import { ANNOUNCE_MS } from "@utils/playback";
import { makeBet, makeDice, makeDiceRound, makePlayed, makeSnapshot } from "@utils/roundFixtures";

import { RoundHud } from "./RoundHud";

vi.mock("@constants/config", async importOriginal => ({
	...(await importOriginal<typeof import("@constants/config")>()),
	GAME_MODE: "multi"
}));

const clock = vi.hoisted(() => ({ now: 10_000 }));
vi.mock("@hooks/useNow", () => ({ useNow: () => clock.now }));

beforeEach(() => {
	clock.now = 10_000;
	useBalanceStore.setState({ balance: "1000.00", currency: "USD" });
	useRoundStore.setState({ round: null, finished: false });
	useSharedRoundStore.setState({ round: null, bet: null, clockOffset: 0, playingId: null });
});

it("counts down the betting window on the server's clock and shows the player's bet", () => {
	// Our clock runs 1 s behind the server's, so the 15 000 ms deadline is 4 s away, not 5.
	useSharedRoundStore.setState({ round: makeSnapshot(), bet: makeBet(), clockOffset: 1_000 });

	render(<RoundHud />);

	expect(screen.getByText("Round 7 — betting closes in 4s")).toBeInTheDocument();
	expect(screen.getByText(/Your bet: \$1\.00 on/)).toBeInTheDocument();
});

it("tells a player who did not bet that they are watching, and shows no win or loss", () => {
	const spectated = makePlayed({
		startedAt: 1_000,
		colour: undefined,
		stake: undefined,
		payout: undefined,
		dice: makeDiceRound({ winners: ["red"], duration: 4, dice: makeDice() })
	});
	useRoundStore.setState({ round: spectated });
	clock.now = 1_000 + ANNOUNCE_MS + 1_000;

	render(<RoundHud />);
	expect(screen.getByText("You are watching this round")).toBeInTheDocument();

	clock.now = 1_000 + ANNOUNCE_MS + 4_000;
	render(<RoundHud />);
	expect(screen.queryByText(/Winner/)).not.toBeInTheDocument();
	expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

it("locks the bet controls unless the shared round is open for betting", () => {
	const { result, rerender } = renderHook(() => useBettingLocked());
	expect(result.current).toBe(true); // nothing heard from the server yet

	useSharedRoundStore.setState({ round: makeSnapshot() });
	rerender();
	expect(result.current).toBe(false);

	useSharedRoundStore.setState({ round: makeSnapshot({ phase: "playing" }) });
	rerender();
	expect(result.current).toBe(true);
});
