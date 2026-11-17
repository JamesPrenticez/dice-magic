import { fireEvent, render } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { useRoundStore } from "@stores/roundStore";
import { makeDiceRound, makePlayed } from "@utils/roundFixtures";

import { DiceScene } from "./DiceScene";

const scene = vi.hoisted(() => ({
	resize: vi.fn(),
	render: vi.fn(),
	dispose: vi.fn(),
	orbit: vi.fn(),
	zoom: vi.fn(),
	resetView: vi.fn()
}));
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

const pointer = (type: string, id: number, x: number, y: number) =>
	fireEvent(
		document.querySelector("canvas")!,
		Object.assign(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }), { pointerId: id })
	);

it("turns and tilts the view when dragged with one finger, and stops once it lifts", () => {
	render(<DiceScene />);
	pointer("pointerdown", 1, 100, 100);
	pointer("pointermove", 1, 90, 120);
	expect(scene.orbit).toHaveBeenCalledOnce();
	const [yaw, pitch] = scene.orbit.mock.calls[0];
	expect(yaw).toBeGreaterThan(0); // dragged left → the view swings round to the right
	expect(pitch).toBeGreaterThan(0); // dragged down → looks more from above

	pointer("pointerup", 1, 90, 120);
	pointer("pointermove", 1, 50, 50);
	expect(scene.orbit).toHaveBeenCalledOnce();
});

it("zooms in when two fingers pinch together, out when they spread, and ignores a pinch's own orbit", () => {
	render(<DiceScene />);
	pointer("pointerdown", 1, 100, 100);
	pointer("pointerdown", 2, 200, 100);
	pointer("pointermove", 2, 150, 100); // 100 px apart → 50
	expect(scene.zoom).toHaveBeenLastCalledWith(2);
	pointer("pointermove", 2, 250, 100); // 50 → 150
	expect(scene.zoom.mock.lastCall?.[0]).toBeCloseTo(1 / 3);
	expect(scene.orbit).not.toHaveBeenCalled();
});

it("zooms with the scroll wheel and resets the view on a double tap", () => {
	render(<DiceScene />);
	const canvas = document.querySelector("canvas")!;
	fireEvent.wheel(canvas, { deltaY: 100 });
	expect(scene.zoom.mock.lastCall?.[0]).toBeGreaterThan(1);
	fireEvent.wheel(canvas, { deltaY: -100 });
	expect(scene.zoom.mock.lastCall?.[0]).toBeLessThan(1);

	fireEvent.doubleClick(canvas);
	expect(scene.resetView).toHaveBeenCalledOnce();
});
