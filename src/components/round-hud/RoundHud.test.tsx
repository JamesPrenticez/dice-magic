import { render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { useBalanceStore } from "@stores/balanceStore";
import { useRoundStore } from "@stores/roundStore";
import type { DiceOutcome } from "@type/api";
import { makeBet, makeOutcome, makeRound } from "@utils/roundFixtures";

import { RoundHud } from "./RoundHud";

const clock = vi.hoisted(() => ({ now: 1_000_000 }));
vi.mock("@hooks/useServerNow", () => ({ useServerNow: () => clock.now }));

const outcome = (winners: DiceOutcome["winners"], eliminated: DiceOutcome["order"] = []): DiceOutcome => ({
	...makeOutcome(winners),
	dice: (["red", "green", "blue", "purple"] as const).map((colour, i) => ({
		colour,
		face: 10 + i,
		distance: 1.5 + i,
		eliminated: eliminated.includes(colour),
		score: eliminated.includes(colour) ? null : 10 + i - (1.5 + i),
		position: [0, 0, 0],
		orientation: [1, 0, 0, 0]
	}))
});

beforeEach(() => {
	clock.now = 1_000_000;
	useBalanceStore.setState({ balance: "1000.00", currency: "USD" });
	useRoundStore.setState({ round: null, bet: null });
});

it("renders nothing before the first round arrives", () => {
	const { container } = render(<RoundHud />);
	expect(container).toBeEmptyDOMElement();
});

it("shows the round number and counts down to the end of betting by the server's clock", () => {
	useRoundStore.setState({ round: makeRound({ number: 12, phase: "betting", deadline: 1_007_200 }) });
	render(<RoundHud />);

	expect(screen.getByText("Round 12")).toBeInTheDocument();
	expect(screen.getByText("Place your bets")).toBeInTheDocument();
	expect(screen.getByRole("timer")).toHaveTextContent("8"); // 7.2 s left rounds up
});

it("never counts below zero", () => {
	useRoundStore.setState({ round: makeRound({ phase: "betting", deadline: 999_000 }) });
	render(<RoundHud />);

	expect(screen.getByRole("timer")).toHaveTextContent("0");
});

it("announces the throwing order before the first die moves", () => {
	useRoundStore.setState({
		round: makeRound({
			phase: "playing",
			playbackStartsAt: 1_001_500,
			order: ["blue", "red", "purple", "green"],
			outcome: outcome(["blue"])
		})
	});
	render(<RoundHud />);

	const order = screen.getByRole("list", { name: "Throwing order" });
	expect(
		within(order)
			.getAllByRole("listitem")
			.map(li => li.textContent?.trim())
	).toEqual(["blue", "red", "purple", "green"]);
});

it("says the dice are rolling once they are in motion", () => {
	useRoundStore.setState({
		round: makeRound({ phase: "playing", playbackStartsAt: 999_000, order: ["red", "green", "blue", "purple"] })
	});
	render(<RoundHud />);

	expect(screen.getByText("The dice are rolling…")).toBeInTheDocument();
	expect(screen.queryByRole("list", { name: "Throwing order" })).not.toBeInTheDocument();
});

it("shows the player's open bet with what it pays — the server's figure", () => {
	useRoundStore.setState({
		round: makeRound({ phase: "betting", deadline: 1_005_000 }),
		bet: makeBet({ colour: "green", stake: "5.00", potentialPayout: "19.00" })
	});
	render(<RoundHud />);

	expect(screen.getByText(/Your bet: \$5\.00 on/)).toHaveTextContent("green — pays $19.00");
});

it("shows no bet line when the player has not bet", () => {
	useRoundStore.setState({ round: makeRound({ phase: "betting", deadline: 1_005_000 }), bet: null });
	render(<RoundHud />);

	expect(screen.queryByText(/Your bet/)).not.toBeInTheDocument();
});

it("names the winner and lays out every die's score at results", () => {
	useRoundStore.setState({
		round: makeRound({ phase: "results", deadline: 1_004_000, outcome: outcome(["blue"], ["red"]) })
	});
	render(<RoundHud />);

	expect(screen.getByText("Winner: blue")).toBeInTheDocument();
	const rows = within(screen.getByRole("table", { name: "Scores" })).getAllByRole("row");
	expect(rows).toHaveLength(5); // header + four dice
	expect(rows[1]).toHaveTextContent("red"); // eliminated: no score
	expect(rows[1]).toHaveTextContent("out");
	expect(rows[3]).toHaveTextContent("blue ★");
	expect(rows[3]).toHaveTextContent("12"); // face
	expect(rows[3]).toHaveTextContent("3.50 cm");
	expect(rows[3]).toHaveTextContent("8.50"); // 12 − 3.5
});

it("lists every joint winner, and says so when there is none", () => {
	useRoundStore.setState({ round: makeRound({ phase: "results", outcome: outcome(["red", "blue"]) }) });
	const { unmount } = render(<RoundHud />);
	expect(screen.getByText("Winner: red & blue")).toBeInTheDocument();
	unmount();

	useRoundStore.setState({
		round: makeRound({ phase: "results", outcome: outcome([], ["red", "green", "blue", "purple"]) })
	});
	render(<RoundHud />);
	expect(screen.getByText("No winner")).toBeInTheDocument();
});

it.each([
	[makeBet({ status: "won", payout: "3.80" }), "You won $3.80"],
	[makeBet({ status: "lost", payout: "0.00" }), "No win"],
	[makeBet({ status: "refunded", payout: "1.00" }), "Stake refunded $1.00"]
])("tells the player how their bet came out at results (%#)", (bet, text) => {
	useRoundStore.setState({ round: makeRound({ phase: "results", outcome: outcome(["red"]) }), bet });
	render(<RoundHud />);

	expect(screen.getByRole("status")).toHaveTextContent(text);
});

it("does not call the bet settled while the dice are still rolling", () => {
	useRoundStore.setState({
		round: makeRound({ phase: "playing", playbackStartsAt: 999_000 }),
		bet: makeBet({ status: "open" })
	});
	render(<RoundHud />);

	expect(screen.queryByRole("status")).not.toBeInTheDocument();
});
