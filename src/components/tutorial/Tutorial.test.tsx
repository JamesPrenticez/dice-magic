import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it } from "vitest";

import { useGameStore } from "@stores/gameStore";
import { useRoundStore } from "@stores/roundStore";

import { Tutorial } from "./Tutorial";

beforeEach(() => {
	useGameStore.setState({ phase: "tutorial", skipTutorial: false });
	useRoundStore.getState().clearRound();
});

const next = () => userEvent.click(screen.getByRole("button", { name: "Next" }));

it("walks the four steps, each putting the right throw on the board, and Play starts the game", async () => {
	render(<Tutorial />);
	expect(screen.getByText("This is the arena")).toBeInTheDocument();
	expect(useRoundStore.getState().round).toBeNull(); // no dice yet

	await next();
	expect(screen.getByText("Fall off and you're out")).toBeInTheDocument();
	expect(useRoundStore.getState().round?.dice.winners).toEqual([]); // the one die thrown off the edge

	await next();
	expect(screen.getByText("Roll − distance = score")).toBeInTheDocument();
	expect(useRoundStore.getState().round?.dice.winners).toEqual(["red"]);

	await next();
	expect(screen.getByText("Pick a colour")).toBeInTheDocument();
	expect(useRoundStore.getState().round?.dice.winners).toEqual(["red"]); // the board is left as it was

	await userEvent.click(screen.getByRole("button", { name: "Play" }));
	expect(useGameStore.getState().phase).toBe("game");
});

it("settles the demo rounds itself, and takes them away on the way out", async () => {
	const { unmount } = render(<Tutorial />);
	await next();
	expect(useRoundStore.getState().finished).toBe(true);

	unmount();
	expect(useRoundStore.getState().round).toBeNull();
});

it("the chevrons step back and forward, and stop at the ends", async () => {
	render(<Tutorial />);
	expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();

	await userEvent.click(screen.getByRole("button", { name: "Forward" }));
	expect(screen.getByText("Fall off and you're out")).toBeInTheDocument();

	await userEvent.click(screen.getByRole("button", { name: "Previous" }));
	expect(screen.getByText("This is the arena")).toBeInTheDocument();
	expect(useRoundStore.getState().round).toBeNull();

	for (let i = 0; i < 3; i++) await userEvent.click(screen.getByRole("button", { name: "Forward" }));
	expect(screen.getByText("Pick a colour")).toBeInTheDocument();
	expect(screen.getByRole("button", { name: "Forward" })).toBeDisabled();
});
