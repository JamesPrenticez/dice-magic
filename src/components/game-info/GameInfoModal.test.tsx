import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { MAX_WIN_MULTIPLIER, REFUND_MULTIPLIER, RTP_PERCENT, WIN_PAYOUTS } from "@constants/rules";

import { GameInfoModal, GENERAL_DISCLAIMER } from "./GameInfoModal";

const open = (onClose = () => {}) => render(<GameInfoModal onClose={onClose} />);

it("states how the game is played and what wins", () => {
	open();
	const rules = screen.getByRole("region", { name: "How to play" });

	expect(rules).toHaveTextContent("Four D20 dice");
	expect(rules).toHaveTextContent("your stake is returned");
	expect(rules).toHaveTextContent("The server decides the result of every round");
});

it("explains the scoring in words and with a diagram of a score and of an elimination", () => {
	open();
	const scoring = screen.getByRole("region", { name: "Scoring" });

	expect(scoring).toHaveTextContent("minus the distance from the centre");
	expect(scoring).toHaveTextContent("eliminated and cannot win");
	expect(within(scoring).getByRole("img", { name: /scores 16 minus 9.8, which is 6.2/ })).toBeInTheDocument();
	expect(within(scoring).getByRole("img", { name: /outside the arena is eliminated/ })).toBeInTheDocument();
});

it("shows the three steps of a round as pictures with captions", () => {
	open();
	const steps = within(screen.getByRole("list", { name: "The three steps of a round" })).getAllByRole("listitem");

	expect(steps.map(step => step.textContent)).toEqual([
		"1. Pick a colour and your bet",
		"2. Watch the dice roll",
		"3. The highest score wins"
	]);
	for (const step of steps) expect(within(step).getByRole("img")).toHaveAccessibleName();
});

it("gives each colour its own card with the cost, RTP and max win of that mode", () => {
	open();
	const cards = within(screen.getByRole("list", { name: "The four bet modes" })).getAllByRole("listitem");

	expect(cards).toHaveLength(4);
	expect(cards.map(card => card.textContent)).toEqual(
		["red", "green", "blue", "purple"].map(c => `${c}Cost 1.00xRTP 95.00%Max win 3.80x`)
	);
});

it("numbers the controls to match the screenshot, with a picture for wide and narrow screens", () => {
	open();
	const controls = screen.getByRole("region", { name: "Controls" });

	expect(within(controls).getByRole("img", { name: /each control numbered/ })).toBeInTheDocument();
	expect(
		within(controls)
			.getAllByText(/^\d$/)
			.map(badge => badge.textContent)
	).toEqual(["1", "2", "3", "4", "5", "6"]);
});

it("describes the replay, with a picture of its panel", () => {
	open();
	const replay = screen.getByRole("region", { name: "Replay" });

	expect(replay).toHaveTextContent("Replay last round");
	expect(within(replay).getByRole("img", { name: /replay panel/ })).toBeInTheDocument();
});

it("states what a bet costs and every payout, from the rules constants", () => {
	open();
	expect(screen.getByRole("region", { name: "Bet modes" })).toHaveTextContent("1.00x");

	const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
	expect(rows.map(row => row.textContent)).toEqual([
		"Your colour wins alone3.80x",
		"2 colours tie1.90x",
		"3 colours tie1.27x",
		"4 colours tie0.95x",
		"Every die eliminated1.00x (stake returned)"
	]);
	expect(Object.keys(WIN_PAYOUTS)).toHaveLength(4);
	expect(REFUND_MULTIPLIER).toBe(1);
});

it("states the RTP and the maximum win", () => {
	open();
	const section = screen.getByRole("region", { name: "RTP and max win" });
	expect(section).toHaveTextContent(`RTP: ${RTP_PERCENT.toFixed(2)}% for every colour`);
	expect(section).toHaveTextContent(`Max win: ${MAX_WIN_MULTIPLIER.toFixed(2)}x your bet`);
});

it("describes each control the player can use", () => {
	open();
	const controls = screen.getByRole("region", { name: "Controls" });
	for (const name of ["Colours", "Bet", "Place bet", "Balance", "Sound", "Menu"]) {
		expect(within(controls).getByText(name, { selector: "dt" })).toBeInTheDocument();
	}
});

it("carries Stake's general disclaimer, every point of it", () => {
	open();
	const disclaimer = screen.getByRole("region", { name: "General disclaimer" });
	expect(disclaimer).toHaveTextContent(GENERAL_DISCLAIMER);
	for (const point of [
		"Malfunction voids all wins and plays",
		"A consistent internet connection is required",
		"reload the game to finish any uncompleted rounds",
		"The expected return is calculated over many plays",
		"not representative of any physical device",
		"Winnings are settled according to the amount received from the Remote Game Server",
		"TM and © 2026 Engine."
	]) {
		expect(disclaimer).toHaveTextContent(point);
	}
});

it("closes from the close button, the Escape key and the backdrop, but not from a click inside", () => {
	const onClose = vi.fn();
	open(onClose);

	fireEvent.click(screen.getByRole("dialog"));
	expect(onClose).not.toHaveBeenCalled();

	fireEvent.click(screen.getByRole("button", { name: "Close" }));
	fireEvent.keyDown(window, { key: "Escape" });
	fireEvent.keyDown(window, { key: "Enter" });
	expect(onClose).toHaveBeenCalledTimes(2);

	fireEvent.click(screen.getByRole("dialog").parentElement!);
	expect(onClose).toHaveBeenCalledTimes(3);
});
