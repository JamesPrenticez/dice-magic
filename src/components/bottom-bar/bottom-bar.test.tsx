import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { ApiError } from "@api";
import { useAudioStore } from "@stores/audioStore";
import { useBetStore } from "@stores/betStore";
import { useRoundStore } from "@stores/roundStore";
import { makeRound } from "@utils/roundFixtures";

import { BottomBar } from "./bottom-bar";

beforeEach(() => {
	useBetStore.setState({ chip: 100, colour: null });
	useRoundStore.setState({ round: null, finished: false });
});

it("keeps the bet button off until a colour is picked, then calls onPlay when it is tapped", () => {
	const onPlay = vi.fn();
	render(<BottomBar onPlay={onPlay} onOpenGameInfo={() => {}} onOpenReplay={() => {}} />);
	expect(screen.getByRole("button", { name: "Place a bet" })).toBeDisabled();

	fireEvent.click(screen.getByRole("button", { name: "blue" }));
	expect(useBetStore.getState().colour).toBe("blue");
	expect(screen.getByRole("button", { name: "blue" })).toHaveAttribute("aria-pressed", "true");

	fireEvent.click(screen.getByRole("button", { name: "Place a bet" }));
	expect(onPlay).toHaveBeenCalledOnce();
});

it("shows a tooltip on the bet button when the server refuses the bet for lack of funds", async () => {
	const onPlay = vi.fn().mockRejectedValue(new ApiError(400, "ERR_IPB", "insufficient balance"));
	render(<BottomBar onPlay={onPlay} onOpenGameInfo={() => {}} onOpenReplay={() => {}} />);
	fireEvent.click(screen.getByRole("button", { name: "blue" }));
	fireEvent.click(screen.getByRole("button", { name: "Place a bet" }));
	expect(await screen.findByRole("alert")).toHaveTextContent("Insufficient funds");
});

it("offers all four colours and lets the pick change before a bet is placed", () => {
	render(<BottomBar onPlay={() => {}} onOpenGameInfo={() => {}} onOpenReplay={() => {}} />);
	for (const name of ["red", "green", "blue", "purple"]) {
		expect(screen.getByRole("button", { name })).toBeInTheDocument();
	}

	fireEvent.click(screen.getByRole("button", { name: "red" }));
	fireEvent.click(screen.getByRole("button", { name: "purple" }));
	expect(useBetStore.getState().colour).toBe("purple");
});

it("locks the bet button, colours and stake while a round is playing", () => {
	useBetStore.setState({ colour: "red" });
	useRoundStore.getState().startRound(makeRound());
	render(<BottomBar onPlay={() => {}} onOpenGameInfo={() => {}} onOpenReplay={() => {}} />);

	expect(screen.getByRole("button", { name: "Place a bet" })).toBeDisabled();
	expect(screen.getByRole("button", { name: "red" })).toBeDisabled();
	expect(screen.getByRole("button", { name: "increase bet" })).toBeDisabled();
});

it("unlocks again once the round has been settled", () => {
	useBetStore.setState({ colour: "red" });
	useRoundStore.getState().startRound(makeRound());
	useRoundStore.getState().finishRound();
	render(<BottomBar onPlay={() => {}} onOpenGameInfo={() => {}} onOpenReplay={() => {}} />);

	expect(screen.getByRole("button", { name: "green" })).toBeEnabled();
	expect(screen.getByRole("button", { name: "Place a bet" })).toBeEnabled();
});

it("shows the stake inside the bet button, and follows it as the stake changes", () => {
	render(<BottomBar onPlay={() => {}} onOpenGameInfo={() => {}} onOpenReplay={() => {}} />);
	expect(screen.queryByText("Total bet")).not.toBeInTheDocument();
	expect(screen.getByRole("button", { name: "Place a bet" })).not.toHaveTextContent("$");

	act(() => useBetStore.setState({ colour: "red" }));
	expect(screen.getByRole("button", { name: "Place a bet" })).toHaveTextContent("$1.00");

	act(() => useBetStore.setState({ chip: 500 }));
	expect(screen.getByRole("button", { name: "Place a bet" })).toHaveTextContent("$5.00");
});

it("opens the stake quick-select popup and picks a value from it", () => {
	render(<BottomBar onPlay={() => {}} onOpenGameInfo={() => {}} onOpenReplay={() => {}} />);

	fireEvent.click(screen.getByRole("button", { name: /^bet\s/i }));
	fireEvent.click(screen.getByRole("button", { name: "$5.00" }));

	expect(useBetStore.getState().chip).toBe(500);
});

it("toggles mute from the audio button, even while a round is playing", () => {
	useRoundStore.getState().startRound(makeRound());
	render(<BottomBar onPlay={() => {}} onOpenGameInfo={() => {}} onOpenReplay={() => {}} />);

	fireEvent.click(screen.getByRole("button", { name: "Mute" }));
	expect(screen.getByRole("button", { name: "Unmute" })).toHaveAttribute("aria-pressed", "true");
});

it("opens a master volume slider from the audio button and sets the volume", () => {
	render(<BottomBar onPlay={() => {}} onOpenGameInfo={() => {}} onOpenReplay={() => {}} />);
	expect(screen.queryByRole("slider", { name: "Master volume" })).not.toBeInTheDocument();

	fireEvent.click(screen.getByRole("button", { name: /mute/i }));
	fireEvent.change(screen.getByRole("slider", { name: "Master volume" }), { target: { value: "0.3" } });
	expect(useAudioStore.getState().masterVolume).toBe(0.3);
});

it("opens a menu from the menu button, and closes it on a click elsewhere or on the button again", () => {
	render(<BottomBar onPlay={() => {}} onOpenGameInfo={() => {}} onOpenReplay={() => {}} />);
	expect(screen.queryByRole("menu")).not.toBeInTheDocument();

	const button = screen.getByRole("button", { name: "Menu" });
	fireEvent.click(button);
	expect(screen.getByRole("menu")).toBeInTheDocument();
	expect(button).toHaveAttribute("aria-expanded", "true");

	fireEvent.click(button);
	expect(screen.queryByRole("menu")).not.toBeInTheDocument();

	fireEvent.click(button);
	fireEvent.mouseDown(document.body);
	expect(screen.queryByRole("menu")).not.toBeInTheDocument();
});

it("only shows one popover at a time: the menu replaces the volume slider", () => {
	render(<BottomBar onPlay={() => {}} onOpenGameInfo={() => {}} onOpenReplay={() => {}} />);
	fireEvent.click(screen.getByRole("button", { name: /mute/i }));
	expect(screen.getByRole("slider", { name: "Master volume" })).toBeInTheDocument();

	fireEvent.click(screen.getByRole("button", { name: "Menu" }));
	expect(screen.getByRole("menu")).toBeInTheDocument();
	expect(screen.queryByRole("slider", { name: "Master volume" })).not.toBeInTheDocument();
});

it("keeps Replay last round off until a round has finished, and never while one is playing", () => {
	render(<BottomBar onPlay={() => {}} onOpenGameInfo={() => {}} onOpenReplay={() => {}} />);
	fireEvent.click(screen.getByRole("button", { name: "Menu" }));
	expect(screen.getByRole("menuitem", { name: /replay last round/i })).toBeDisabled();

	act(() => useRoundStore.getState().startRound(makeRound({ simId: 7 })));
	expect(screen.getByRole("menuitem", { name: /replay last round/i })).toBeDisabled();

	act(() => useRoundStore.getState().finishRound());
	expect(screen.getByRole("menuitem", { name: /replay last round/i })).toBeEnabled();
});

it("opens the replay and closes the menu when Replay last round is chosen", () => {
	const onOpenReplay = vi.fn();
	useRoundStore.getState().startRound(makeRound({ simId: 7 }));
	useRoundStore.getState().finishRound();
	render(<BottomBar onPlay={() => {}} onOpenGameInfo={() => {}} onOpenReplay={onOpenReplay} />);

	fireEvent.click(screen.getByRole("button", { name: "Menu" }));
	fireEvent.click(screen.getByRole("menuitem", { name: /replay last round/i }));

	expect(onOpenReplay).toHaveBeenCalledOnce();
	expect(screen.queryByRole("menu")).not.toBeInTheDocument();
});

it("does not offer a replay for a round with no simulation id (a shared round)", () => {
	useRoundStore.getState().startRound(makeRound({ simId: undefined }));
	useRoundStore.getState().finishRound();
	render(<BottomBar onPlay={() => {}} onOpenGameInfo={() => {}} onOpenReplay={() => {}} />);

	fireEvent.click(screen.getByRole("button", { name: "Menu" }));
	expect(screen.getByRole("menuitem", { name: /replay last round/i })).toBeDisabled();
});

it("opens the game info from the menu, before any round has been played, and closes the menu", () => {
	const onOpenGameInfo = vi.fn();
	render(<BottomBar onPlay={() => {}} onOpenGameInfo={onOpenGameInfo} onOpenReplay={() => {}} />);

	fireEvent.click(screen.getByRole("button", { name: "Menu" }));
	fireEvent.click(screen.getByRole("menuitem", { name: "Game info" }));

	expect(onOpenGameInfo).toHaveBeenCalledOnce();
	expect(screen.queryByRole("menu")).not.toBeInTheDocument();
});

it("shows the autoplay and turbo buttons disabled until they are built", () => {
	render(<BottomBar onPlay={() => {}} onOpenGameInfo={() => {}} onOpenReplay={() => {}} />);
	expect(screen.getByRole("button", { name: "Autoplay" })).toBeDisabled();
	expect(screen.getByRole("button", { name: "Turbo mode" })).toBeDisabled();
});
