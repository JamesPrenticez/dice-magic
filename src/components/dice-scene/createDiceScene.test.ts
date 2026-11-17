import type { MeshStandardMaterial } from "three";
import { beforeEach, expect, it, vi } from "vitest";

import type { DieSample } from "@utils/playback";

import { createDiceScene } from "./createDiceScene";

// happy-dom has no WebGL: replace only the renderer, so the scene graph itself is built and posed for real.
const renderer = vi.hoisted(() => ({ setPixelRatio: vi.fn(), setSize: vi.fn(), render: vi.fn(), dispose: vi.fn() }));
vi.mock("three", async importOriginal => ({
	...(await importOriginal<typeof import("three")>()),
	WebGLRenderer: class {
		shadowMap = {};
		setPixelRatio = renderer.setPixelRatio;
		setSize = renderer.setSize;
		render = renderer.render;
		dispose = renderer.dispose;
	}
}));

const sample = (overrides: Partial<DieSample> = {}): DieSample => ({
	position: [1, 2, 3],
	quaternion: [1, 0, 0, 0],
	visible: true,
	state: "normal",
	...overrides
});

beforeEach(() => vi.clearAllMocks());

const make = () => createDiceScene(document.createElement("canvas"));

it("builds four dice, hidden until there is something to show", () => {
	const scene = make();
	expect(scene.dice).toHaveLength(4);
	expect(scene.dice.every(d => !d.visible)).toBe(true);
});

it("poses each die from its sample, in the sim frame, and draws", () => {
	const scene = make();
	scene.render([
		sample({ position: [4, 5, 6], quaternion: [0.5, 0.5, 0.5, 0.5] }),
		sample({ visible: false }),
		sample(),
		sample()
	]);

	expect(scene.dice[0].position.toArray()).toEqual([4, 5, 6]);
	// The sample is [w, x, y, z]; Three wants x, y, z, w.
	expect(scene.dice[0].quaternion.toArray()).toEqual([0.5, 0.5, 0.5, 0.5]);
	expect(scene.dice[1].visible).toBe(false);
	expect(renderer.render).toHaveBeenCalledOnce();
});

it("makes the winners glow and fades the eliminated", () => {
	const scene = make();
	scene.render([sample({ state: "winner" }), sample({ state: "eliminated" }), sample(), sample()]);
	const [winner, eliminated, normal] = scene.dice.map(d => d.material as MeshStandardMaterial);

	expect(winner.emissive.getHex()).not.toBe(0);
	expect(eliminated.opacity).toBeLessThan(1);
	expect(normal.emissive.getHex()).toBe(0);
	expect(normal.opacity).toBe(1);

	scene.render([sample(), sample(), sample(), sample()]); // a new round clears the markings
	expect(winner.emissive.getHex()).toBe(0);
	expect(eliminated.opacity).toBe(1);
});

it("fits the arena into a narrow portrait screen by pulling the camera back", () => {
	const scene = make();
	scene.resize(1200, 600);
	const landscape = scene.camera.position.length();
	scene.resize(400, 800);
	const portrait = scene.camera.position.length();

	expect(scene.camera.aspect).toBe(0.5);
	expect(renderer.setSize).toHaveBeenLastCalledWith(400, 800, false);
	expect(portrait).toBeGreaterThan(landscape);
});

it("looks down at the arena centre from a fixed angle", () => {
	const scene = make();
	scene.resize(800, 600);
	expect(scene.camera.position.y).toBeGreaterThan(0);
	expect(scene.camera.position.z).toBeGreaterThan(0);
	expect(scene.camera.position.x).toBe(0);
});

it("eases in on the winner, and back out to the whole arena for the next round", () => {
	vi.useFakeTimers();
	const scene = make();
	scene.resize(400, 800);
	const wide = scene.camera.position.length();
	const hidden = sample({ visible: false });

	for (let i = 0; i < 120; i++) {
		vi.advanceTimersByTime(16);
		scene.render([sample({ position: [10, 0, 1], state: "winner" }), hidden, hidden, hidden]);
	}
	expect(scene.camera.position.length()).toBeLessThan(wide / 2);

	for (let i = 0; i < 240; i++) {
		vi.advanceTimersByTime(16);
		scene.render([hidden, hidden, hidden, hidden]);
	}
	expect(scene.camera.position.length()).toBeCloseTo(wide, 0);
	vi.useRealTimers();
});

it("releases the renderer when disposed", () => {
	make().dispose();
	expect(renderer.dispose).toHaveBeenCalledOnce();
});
