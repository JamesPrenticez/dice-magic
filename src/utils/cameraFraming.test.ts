import { expect, it } from "vitest";

import { FIT_RADIUS, frameDice } from "./cameraFraming";
import type { DieSample } from "./playback";

const die = (x: number, y: number, overrides: Partial<DieSample> = {}): DieSample => ({
	position: [x, y, 1],
	quaternion: [1, 0, 0, 0],
	visible: true,
	state: "normal",
	...overrides
});
const hidden = die(0, 0, { visible: false });

const winner = (x: number, y: number) => die(x, y, { state: "winner" });

it("shows the whole arena until the round is decided", () => {
	expect(frameDice([die(10, 0), die(14, 0), hidden, hidden])).toEqual({ center: [0, 0, 0], radius: FIT_RADIUS });
});

it("zooms in on a lone winner", () => {
	const { center, radius } = frameDice([winner(10, 5), die(-15, 0), hidden, hidden]);
	expect(center).toEqual([10, 5, 1]);
	expect(radius).toBeLessThan(FIT_RADIUS / 2);
});

it("frames tied winners together and never wider than the arena", () => {
	const tied = frameDice([winner(-8, 0), winner(8, 0), die(15, 0), hidden]);
	expect(tied.center).toEqual([0, 0, 1]);
	expect(frameDice([winner(-30, 0), winner(30, 0)]).radius).toBe(FIT_RADIUS);
});

it("shows the whole arena when every die was eliminated", () => {
	expect(frameDice([die(5, 5, { state: "eliminated" }), hidden, hidden, hidden]).radius).toBe(FIT_RADIUS);
});
