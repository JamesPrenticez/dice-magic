import { render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { useBalanceStore } from "@stores/balanceStore";
import { useRoundStore } from "@stores/roundStore";
import type { Colour } from "@type/api";
import { ANNOUNCE_MS } from "@utils/playback";
import { makeDice, makeDiceRound, makePlayed } from "@utils/roundFixtures";

import { RoundHud } from "./RoundHud";

const clock = vi.hoisted(() => ({ now: 1_000 }));
vi.mock("@hooks/useNow", () => ({ useNow: () => clock.now }));

/** A round that started at t = 1000 and plays for 4 s after the announcement. */
const round = (winners: Colour[], overrides = {}, eliminated: string[] = []) =>
	makePlayed({
		startedAt: 1_000,
		colour: "red",
		stake: "2.00",
		payout: "7.60",
		dice: makeDiceRound({ winners, duration: 4, dice: makeDice(eliminated) }),
		...overrides
	});
const afterReplay = 1_000 + ANNOUNCE_MS + 4_000;

beforeEach(() => {
	clock.now = 1_000;
	useBalanceStore.setState({ balance: "1000.00", currency: "USD" });
	useRoundStore.setState({ round: null, finished: false });
});

it("prompts for a bet before there is a round", () => {
	render(<RoundHud />);
	expect(screen.getByText("Pick a colour and place your bet")).toBeInTheDocument();
});

it("announces the throwing order and shows the player's bet, but not what it pays", () => {
	useRoundStore.setState({ round: round(["red"]) });
	render(<RoundHud />);

	expect(screen.getByText("Throwing order")).toBeInTheDocument();
	const order = within(screen.getByRole("list", { name: "Throwing order" })).getAllByRole("listitem");
	expect(order.map(li => li.textContent?.trim())).toEqual(["red", "green", "blue", "purple"]);
	expect(screen.getByText(/Your bet: \$2\.00 on/)).toBeInTheDocument();
	expect(screen.queryByText(/7\.60/)).not.toBeInTheDocument();
});

it("says the dice are rolling once they are thrown, and drops the order", () => {
	clock.now = 1_000 + ANNOUNCE_MS + 1_000;
	useRoundStore.setState({ round: round(["red"]) });
	render(<RoundHud />);

	expect(screen.getByText("The dice are rolling…")).toBeInTheDocument();
	expect(screen.queryByRole("list", { name: "Throwing order" })).not.toBeInTheDocument();
});

it("comments on each throw as it is made, and says nothing for a round without throw types", () => {
	clock.now = 1_000 + ANNOUNCE_MS + 1_300;
	const dice = makeDiceRound({
		winners: ["red"],
		duration: 4,
		dice: makeDice(),
		throws: [
			{ colour: "red", kind: "drive" },
			{ colour: "green", kind: "strike", target: "red" }
		]
	});
	useRoundStore.setState({ round: round(["red"], { dice }) });
	const { unmount } = render(<RoundHud />);
	expect(screen.getByText("Green fires straight at Red!")).toBeInTheDocument();
	unmount();

	useRoundStore.setState({ round: round(["red"]) });
	render(<RoundHud />);
	expect(screen.queryByText(/fires straight|rolls it gently/)).not.toBeInTheDocument();
});

it("names the winner and shows the player's win with the scoreboard once the dice settle", () => {
	clock.now = afterReplay;
	useRoundStore.setState({ round: round(["red"]) });
	render(<RoundHud />);

	expect(screen.getAllByText(/Winner/)).toHaveLength(1); // the banner only, no heading
	expect(screen.getByRole("status")).toHaveTextContent("Winner $7.60");
	expect(screen.getByRole("table", { name: "Scores" })).toBeInTheDocument();
	expect(screen.queryByText(/Your bet:/)).not.toBeInTheDocument();
});

it("shows a tie's winners together", () => {
	clock.now = afterReplay;
	useRoundStore.setState({ round: round(["red", "blue"], { payout: "3.80" }) });
	render(<RoundHud />);

	expect(screen.getAllByText(/Winner/)).toHaveLength(1); // the banner only, no heading
	expect(screen.getByRole("status")).toHaveTextContent("Winner $3.80");
});

it("shows a loss as no win", () => {
	clock.now = afterReplay;
	useRoundStore.setState({ round: round(["blue"], { payout: "0.00", active: false }) });
	render(<RoundHud />);

	expect(screen.getByRole("status")).toHaveTextContent("No win");
});

it("refunds the stake when every die was eliminated", () => {
	clock.now = afterReplay;
	useRoundStore.setState({ round: round([], { payout: "2.00" }, ["red", "green", "blue", "purple"]) });
	render(<RoundHud />);

	expect(screen.getByText("No winner")).toBeInTheDocument();
	expect(screen.getByRole("status")).toHaveTextContent("Stake refunded $2.00");
});

it("shows money in the currency it is given, over the session's, for a replay with no session", () => {
	useRoundStore.setState({ round: round(["red"]) });
	render(<RoundHud currency="EUR" />);

	expect(screen.getByText(/Your bet: €2\.00 on/)).toBeInTheDocument();
});

it("shows an eliminated die as out in the scoreboard", () => {
	clock.now = afterReplay;
	useRoundStore.setState({ round: round(["blue"], { payout: "0.00" }, ["red"]) });
	render(<RoundHud />);

	const rows = within(screen.getByRole("table", { name: "Scores" })).getAllByRole("row");
	expect(within(rows[4]).getByText("out")).toBeInTheDocument(); // the eliminated die sorts last
});

it("announces what the winning die earned in the payout banner, with its multiplier, only for a win", () => {
	clock.now = afterReplay;
	const banner = (bonus: "twenty" | "bullseye" | "max" | null, payoutMultiplier?: number) => {
		useRoundStore.setState({
			round: round(["red"], {
				payoutMultiplier,
				dice: makeDiceRound({ winners: ["red"], duration: 4, dice: makeDice(), bonus })
			})
		});
		return render(<RoundHud />);
	};

	for (const [bonus, multiplier, label, shown] of [
		["twenty", 5, "Rolled a 20!", "5.00x"],
		["bullseye", 7, "Bullseye!", "7.00x"],
		["max", 50, "A 20 in the bullseye! Max win!", "50.00x"]
	] as const) {
		const { unmount } = banner(bonus, multiplier);
		expect(screen.getByRole("status")).toHaveTextContent(`${label}${shown}`);
		// Label and multiplier share one element, which carries the tier its gradient is chosen by.
		expect(screen.getByText(label).closest("[data-tier]")).toBe(screen.getByText(shown).closest("[data-tier]"));
		expect(screen.getByText(label).closest("[data-tier]")).toHaveAttribute("data-tier", bonus);
		unmount();
	}

	banner(null, 3.22);
	expect(screen.getByRole("status")).toHaveTextContent(/^Winner \$7\.60$/); // a plain win shows no tier
});

it("names the bonus without a multiplier when the round does not say one (a shared round)", () => {
	clock.now = afterReplay;
	useRoundStore.setState({
		round: round(["red"], { dice: makeDiceRound({ winners: ["red"], duration: 4, dice: makeDice(), bonus: "twenty" }) })
	});
	render(<RoundHud />);

	expect(screen.getByRole("status")).toHaveTextContent("Rolled a 20!");
	expect(screen.getByRole("status")).not.toHaveTextContent("x");
});

it("announces nothing for a bet that lost, even when the winner earned a bonus", () => {
	clock.now = afterReplay;
	useRoundStore.setState({
		round: round(["green"], {
			dice: makeDiceRound({ winners: ["green"], duration: 4, dice: makeDice(), bonus: "max" })
		})
	});
	render(<RoundHud />);

	expect(screen.getByRole("status")).toHaveTextContent("No win");
	expect(screen.queryByText(/Max win/)).not.toBeInTheDocument();
});
