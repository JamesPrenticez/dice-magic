import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

import { useGameStore } from "@stores/gameStore";

import { Tutorial } from "./Tutorial";

beforeEach(() => {
	useGameStore.setState({ phase: "tutorial", skipTutorial: false });
	window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
});

it("walks the two slides and Play starts the game", async () => {
	render(<Tutorial />);
	expect(screen.getByText("Roll − distance = score")).toBeInTheDocument();

	await userEvent.click(screen.getByRole("button", { name: "Next" }));
	expect(screen.getByText("Pick a colour")).toBeInTheDocument();

	await userEvent.click(screen.getByRole("button", { name: "Play" }));
	expect(useGameStore.getState().phase).toBe("game");
});

it("the demo loop plays through to the winner", () => {
	vi.useFakeTimers();
	render(<Tutorial />);
	act(() => {
		vi.advanceTimersByTime(1500 * 5);
	});
	expect(screen.getByText("Red 8 beats blue 5")).toBeInTheDocument();
	vi.useRealTimers();
});
