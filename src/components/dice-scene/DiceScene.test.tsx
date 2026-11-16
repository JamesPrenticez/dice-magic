import { render } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { useRoundStore } from "@stores/roundStore";
import { makeDiceRound, makePlayed } from "@utils/roundFixtures";

import { DiceScene } from "./DiceScene";

const scene = vi.hoisted(() => ({ resize: vi.fn(), render: vi.fn(), dispose: vi.fn() }));
vi.mock("./createDiceScene", () => ({ createDiceScene: () => scene }));

let frame: FrameRequestCallback | undefined;
const observe = vi.fn();
const disconnect = vi.fn();

beforeEach(() => {
	vi.clearAllMocks();
	frame = undefined;
	vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
		frame = cb;
		return 7;
	});
	vi.stubGlobal("cancelAnimationFrame", vi.fn());
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe = observe;
			disconnect = disconnect;
		}
	);
	useRoundStore.setState({ round: null, finished: false });
});

it("sizes the scene to its canvas, and again whenever the canvas is resized", () => {
	render(<DiceScene />);
	expect(scene.resize).toHaveBeenCalledOnce();
	expect(observe).toHaveBeenCalledOnce();
});

it("draws every frame from the round store, hiding the dice when there is no round", () => {
	render(<DiceScene />);
	frame?.(0);

	expect(scene.render).toHaveBeenCalledOnce();
	const samples = scene.render.mock.calls[0][0] as { visible: boolean }[];
	expect(samples).toHaveLength(4);
	expect(samples.every(s => !s.visible)).toBe(true);
});

it("samples the round's keyframes at the local replay time", () => {
	const still = [0, 0, 1, 1, 0, 0, 0];
	useRoundStore.setState({
		round: makePlayed({
			startedAt: 1_000,
			dice: makeDiceRound({ keyframes: [[still, still, still, still]], thrownAt: [0, 0, 0, 0] })
		})
	});
	vi.spyOn(Date, "now").mockReturnValue(10_000); // 9 s in: past the announcement and every throw

	render(<DiceScene />);
	frame?.(0);

	const samples = scene.render.mock.calls[0][0] as { visible: boolean }[];
	expect(samples.every(s => s.visible)).toBe(true);
});

it("keeps drawing, and stops cleanly on unmount", () => {
	const { unmount } = render(<DiceScene />);
	frame?.(0);
	expect(frame).toBeDefined();

	unmount();
	expect(cancelAnimationFrame).toHaveBeenCalledWith(7);
	expect(disconnect).toHaveBeenCalledOnce();
	expect(scene.dispose).toHaveBeenCalledOnce();
});
