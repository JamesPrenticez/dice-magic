import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useBalanceStore } from "@stores/balanceStore";
import { type RoundSnapshot, useRoundStore } from "@stores/roundStore";

import { AUTO_CLOSE_SECONDS, ResultModal } from "./ResultModal";

const round = (net: string, total: string, multiplier: string): RoundSnapshot => ({
	roundId: "r1",
	status: "completed",
	stake: "1.00",
	outcome: { multiplier },
	payout: { total, wagered: "1.00", net }
});

beforeEach(() => {
	vi.useFakeTimers();
	useBalanceStore.setState({ balance: "1000.00", currency: "USD" });
});

afterEach(() => {
	vi.useRealTimers();
	useRoundStore.setState({ round: null });
});

it("shows the server's payout and multiplier for a win", () => {
	useRoundStore.setState({ round: round("1.00", "2.00", "2.00") });
	render(<ResultModal onClose={() => {}} />);

	expect(screen.getByRole("dialog", { name: "Result" })).toBeInTheDocument();
	expect(screen.getByText("You win!")).toBeInTheDocument();
	expect(screen.getByText("$2.00")).toBeInTheDocument();
	expect(screen.getByText("×2")).toBeInTheDocument();
});

it("calls a round that returned less than the stake no win", () => {
	useRoundStore.setState({ round: round("-0.50", "0.50", "0.50") });
	render(<ResultModal onClose={() => {}} />);

	expect(screen.getByText("No win")).toBeInTheDocument();
});

it("closes itself after the countdown", () => {
	useRoundStore.setState({ round: round("1.00", "2.00", "2.00") });
	const onClose = vi.fn();
	render(<ResultModal onClose={onClose} />);

	// One tick per second, each in its own act: the countdown re-arms its timer from state.
	for (let second = 0; second <= AUTO_CLOSE_SECONDS; second++) act(() => vi.advanceTimersByTime(1000));

	expect(onClose).toHaveBeenCalled();
});
