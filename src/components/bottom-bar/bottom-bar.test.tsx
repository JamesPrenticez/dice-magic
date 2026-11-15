import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { useAudioStore } from "@stores/audioStore";
import { useBetStore } from "@stores/betStore";

import { BottomBar } from "./bottom-bar";

beforeEach(() => {
	useBetStore.setState({ chip: 100 });
});

it("calls onPlay when the play button is tapped", () => {
	const onPlay = vi.fn();
	render(<BottomBar playing={false} onPlay={onPlay} />);

	fireEvent.click(screen.getByRole("button", { name: "Play" }));

	expect(onPlay).toHaveBeenCalledOnce();
});

it("locks the play button and the stake while a round is playing", () => {
	render(<BottomBar playing onPlay={() => {}} />);

	expect(screen.getByRole("button", { name: "Play" })).toBeDisabled();
	expect(screen.getByRole("button", { name: "increase bet" })).toBeDisabled();
});

it("shows the stake as the total, and follows it as the stake changes", () => {
	render(<BottomBar playing={false} onPlay={() => {}} />);
	expect(screen.getByText("Total bet")).toBeInTheDocument();
	expect(screen.getAllByText("$1.00").length).toBeGreaterThan(0);

	act(() => useBetStore.setState({ chip: 500 }));
	expect(screen.getAllByText("$5.00").length).toBeGreaterThan(0);
});

it("opens the stake quick-select popup and picks a value from it", () => {
	render(<BottomBar playing={false} onPlay={() => {}} />);

	fireEvent.click(screen.getByRole("button", { name: /^bet/i }));
	fireEvent.click(screen.getByRole("button", { name: "$5.00" }));

	expect(useBetStore.getState().chip).toBe(500);
});

it("toggles mute from the audio button, even mid-round", () => {
	render(<BottomBar playing onPlay={() => {}} />);

	fireEvent.click(screen.getByRole("button", { name: "Mute" }));
	expect(screen.getByRole("button", { name: "Unmute" })).toHaveAttribute("aria-pressed", "true");
});

it("opens a master volume slider from the audio button and sets the volume", () => {
	render(<BottomBar playing={false} onPlay={() => {}} />);
	expect(screen.queryByRole("slider", { name: "Master volume" })).not.toBeInTheDocument();

	fireEvent.click(screen.getByRole("button", { name: /mute/i }));
	fireEvent.change(screen.getByRole("slider", { name: "Master volume" }), { target: { value: "0.3" } });
	expect(useAudioStore.getState().masterVolume).toBe(0.3);
});
