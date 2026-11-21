import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { useRoundStore } from "@stores/roundStore";
import type { ReplayRound } from "@type/api";
import { SOLO_ANNOUNCE_MS } from "@utils/playback";
import type { ReplayParams } from "@utils/replay";
import { makeDice, makeDiceRound } from "@utils/roundFixtures";

import { ReplayScreen } from "./ReplayScreen";

const getReplay = vi.hoisted(() => vi.fn());
vi.mock("@api", () => ({ getReplay }));

const clock = vi.hoisted(() => ({ now: 1_000 }));
vi.mock("@hooks/useNow", () => ({ useNow: () => clock.now }));

const params: ReplayParams = { game: "g", version: "1", mode: "red", event: "7", amount: 2_000_000, currency: "EUR" };

const replay = (overrides: Partial<ReplayRound> = {}): ReplayRound => ({
	betId: "replay-7",
	colour: "red",
	stake: "2.00",
	payout: "7.60",
	active: false,
	costMultiplier: 1.5,
	payoutMultiplier: 3.8,
	dice: makeDiceRound({ winners: ["red"], duration: 4, dice: makeDice() }),
	...overrides
});

beforeEach(() => {
	getReplay.mockReset();
	clock.now = 1_000;
	useRoundStore.setState({ round: null, finished: false });
});

it("shows a loading state, then the bet and its cost with a Play button, and no betting controls", async () => {
	getReplay.mockResolvedValue(replay());
	render(<ReplayScreen params={params} />);
	expect(screen.getByRole("status")).toHaveTextContent("Loading replay…");

	expect(await screen.findByRole("button", { name: "Play" })).toBeInTheDocument();
	expect(getReplay).toHaveBeenCalledWith(params);
	expect(screen.getByText("Cost multiplier").nextElementSibling).toHaveTextContent("1.50x");
	expect(screen.getByText("Real cost").nextElementSibling).toHaveTextContent("€3.00"); // 2.00 x 1.5, in the launch's currency
	expect(screen.queryByText("Payout")).not.toBeInTheDocument(); // not before the dice have rolled
	expect(screen.queryByText(/place a bet/i)).not.toBeInTheDocument();
	expect(useRoundStore.getState().round).toBeNull();
});

it("plays the round as dealt when Play is pressed, and hides Play while it runs", async () => {
	getReplay.mockResolvedValue(replay());
	render(<ReplayScreen params={params} />);
	fireEvent.click(await screen.findByRole("button", { name: "Play" }));

	expect(useRoundStore.getState().round).toMatchObject({ colour: "red", payout: "7.60", announceMs: SOLO_ANNOUNCE_MS });
	expect(screen.queryByRole("button")).not.toBeInTheDocument();
	expect(screen.getByText("Throwing order")).toBeInTheDocument(); // the live HUD takes over
});

it("keeps the payout and win in view when the replay ends, and Play again replays the same round", async () => {
	getReplay.mockResolvedValue(replay());
	const { rerender } = render(<ReplayScreen params={params} />);
	fireEvent.click(await screen.findByRole("button", { name: "Play" }));
	const first = useRoundStore.getState().round;

	clock.now = (first?.startedAt ?? 0) + SOLO_ANNOUNCE_MS + 4_000 + 1;
	rerender(<ReplayScreen params={params} />);

	expect(screen.getByText("Payout").nextElementSibling).toHaveTextContent("3.80x");
	expect(screen.getByText("Win").nextElementSibling).toHaveTextContent("€7.60");
	fireEvent.click(screen.getByRole("button", { name: "Play again" }));
	const second = useRoundStore.getState().round;
	expect(second).not.toBe(first);
	expect(second?.dice).toBe(first?.dice);
});

it("shows an error, and no Play button, when the replay cannot be loaded", async () => {
	vi.spyOn(console, "error").mockImplementation(() => {});
	getReplay.mockRejectedValue(new Error("404"));
	render(<ReplayScreen params={params} />);

	expect(await screen.findByRole("alert")).toHaveTextContent("This replay could not be loaded.");
	expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

it("offers Close only when opened from the game, in every state including a failed load", async () => {
	vi.spyOn(console, "error").mockImplementation(() => {});
	getReplay.mockRejectedValueOnce(new Error("404"));
	const onClose = vi.fn();
	const { unmount } = render(<ReplayScreen params={params} onClose={onClose} />);
	expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument(); // while loading
	await screen.findByRole("alert");
	fireEvent.click(screen.getByRole("button", { name: "Close" })); // after a failure
	expect(onClose).toHaveBeenCalledOnce();
	unmount();

	getReplay.mockResolvedValue(replay());
	render(<ReplayScreen params={params} />);
	await screen.findByRole("button", { name: "Play" });
	expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();
});

it("ignores a replay that arrives after the screen is gone", async () => {
	let resolve!: (r: ReplayRound) => void;
	getReplay.mockReturnValue(new Promise<ReplayRound>(r => (resolve = r)));
	const { unmount } = render(<ReplayScreen params={params} />);
	unmount();
	await act(async () => resolve(replay()));
	expect(useRoundStore.getState().round).toBeNull();
});
