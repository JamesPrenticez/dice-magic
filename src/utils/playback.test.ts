import { describe, expect, it } from "vitest";

import { makeDice, makeDiceRound, makePlayed } from "@utils/roundFixtures";

import {
	ANNOUNCE_MS,
	betResult,
	endsAt,
	FALLEN_BELOW,
	interpolateFrames,
	playbackSeconds,
	sampleRound,
	stageOf
} from "./playback";

/** Two keyframes at 2 Hz: every die sits at x=0 then x=10; die 0 also turns 90° about z. */
const FRAMES = [
	[
		[0, 0, 1, 1, 0, 0, 0],
		[0, 0, 1, 1, 0, 0, 0],
		[0, 0, 1, 1, 0, 0, 0],
		[0, 0, 1, 1, 0, 0, 0]
	],
	[
		[10, 0, 1, Math.SQRT1_2, 0, 0, Math.SQRT1_2],
		[10, 0, 1, 1, 0, 0, 0],
		[10, 0, 1, 1, 0, 0, 0],
		[10, 0, 1, 1, 0, 0, 0]
	]
];

describe("interpolateFrames", () => {
	it("returns the frame itself on a keyframe", () => {
		expect(interpolateFrames(FRAMES, 2, 0)[0].position).toEqual([0, 0, 1]);
		expect(interpolateFrames(FRAMES, 2, 0.5)[0].position).toEqual([10, 0, 1]);
	});

	it("blends position linearly between keyframes", () => {
		expect(interpolateFrames(FRAMES, 2, 0.25)[1].position).toEqual([5, 0, 1]);
	});

	it("blends orientation along the short arc and keeps it a unit quaternion", () => {
		const [w, x, y, z] = interpolateFrames(FRAMES, 2, 0.25)[0].quaternion;
		expect(Math.hypot(w, x, y, z)).toBeCloseTo(1, 10);
		// Halfway to a 90° turn about z is a 45° turn: z = sin(22.5°), w = cos(22.5°).
		expect(z).toBeCloseTo(Math.sin(Math.PI / 8), 3);
		expect(w).toBeCloseTo(Math.cos(Math.PI / 8), 3);
	});

	it("takes the short way round when the second quaternion is the negated twin", () => {
		const negated = [FRAMES[0], FRAMES[1].map(d => [d[0], d[1], d[2], -d[3], -d[4], -d[5], -d[6]])];
		const [w, , , z] = interpolateFrames(negated, 2, 0.25)[0].quaternion;
		expect(z).toBeCloseTo(Math.sin(Math.PI / 8), 3);
		expect(w).toBeCloseTo(Math.cos(Math.PI / 8), 3);
	});

	it("holds the first and last keyframes outside the recorded range", () => {
		expect(interpolateFrames(FRAMES, 2, -5)[0].position).toEqual([0, 0, 1]);
		expect(interpolateFrames(FRAMES, 2, 99)[0].position).toEqual([10, 0, 1]);
	});
});

/** A round that started at t = 1000 ms, so the dice start moving at 1000 + ANNOUNCE_MS. */
const playing = (overrides = {}) =>
	makePlayed({
		startedAt: 1_000,
		dice: makeDiceRound({
			keyframeHz: 2,
			keyframes: FRAMES,
			thrownAt: [0, 0.2, 0.4, 5],
			duration: 1,
			winners: ["blue"]
		}),
		...overrides
	});
/** The clock `s` seconds after the dice start moving. */
const at = (s: number) => 1_000 + ANNOUNCE_MS + s * 1000;

describe("the replay timeline", () => {
	it("counts seconds from the end of the announcement, negative before it", () => {
		expect(playbackSeconds(playing(), at(2.5))).toBe(2.5);
		expect(playbackSeconds(playing(), 1_000)).toBe(-ANNOUNCE_MS / 1000);
	});

	it("announces, then plays, then shows the results", () => {
		expect(stageOf(playing(), 1_000)).toBe("announcing");
		expect(stageOf(playing(), at(0))).toBe("playing");
		expect(stageOf(playing(), at(0.9))).toBe("playing");
		expect(stageOf(playing(), at(1))).toBe("results");
	});

	it("starts the dice sooner when the round carries a shorter announcement", () => {
		const solo = { ...playing(), announceMs: 500 };
		expect(playbackSeconds(solo, 1_500)).toBe(0);
		expect(stageOf(solo, 1_400)).toBe("announcing");
		expect(stageOf(solo, 1_500)).toBe("playing");
	});

	it("ends when the last keyframe has played", () => {
		expect(endsAt(playing())).toBe(at(1));
	});
});

describe("betResult", () => {
	it("is a win when the bet colour is among the winners, even in a tie", () => {
		expect(betResult({ colour: "red", dice: makeDiceRound({ winners: ["red"] }) })).toBe("won");
		expect(betResult({ colour: "red", dice: makeDiceRound({ winners: ["green", "red"] }) })).toBe("won");
	});

	it("is a loss when someone else won", () => {
		expect(betResult({ colour: "red", dice: makeDiceRound({ winners: ["blue"] }) })).toBe("lost");
	});

	it("is a refund when every die was eliminated", () => {
		expect(betResult({ colour: "red", dice: makeDiceRound({ winners: [] }) })).toBe("refunded");
	});
});

describe("sampleRound", () => {
	it("shows nothing with no round", () => {
		expect(sampleRound(null, 0).every(d => !d.visible)).toBe(true);
	});

	it("shows each die only from the moment it is thrown", () => {
		const visible = (s: number) => sampleRound(playing(), at(s)).map(d => d.visible);
		expect(visible(-1)).toEqual([false, false, false, false]); // announcement
		expect(visible(0.1)).toEqual([true, false, false, false]);
		expect(visible(0.3)).toEqual([true, true, false, false]);
		expect(visible(0.5)).toEqual([true, true, true, false]); // the fourth waits until t = 5
	});

	it("draws the die at the size of the round's physics version, and at V1's for one it does not know", () => {
		const radius = (version: string) =>
			sampleRound(
				playing({ dice: makeDiceRound({ version, keyframeHz: 2, keyframes: FRAMES, thrownAt: [0, 0, 0, 0] }) }),
				at(0.1)
			)[0].radius;
		expect(radius("physics-v1")).toBe(1.8);
		expect(radius("physics-v2")).toBe(2);
		expect(radius("physics-v9")).toBe(1.8);
	});

	it("poses visible dice from the keyframes at the elapsed time", () => {
		const [red] = sampleRound(playing(), at(0.25));
		expect(red.position).toEqual([5, 0, 1]);
	});

	it("marks the winners and the eliminated once the replay is over", () => {
		const round = playing({
			dice: makeDiceRound({
				keyframeHz: 2,
				keyframes: FRAMES,
				thrownAt: [0, 0, 0, 0],
				duration: 1,
				winners: ["blue"],
				dice: makeDice(["red"])
			})
		});
		const sample = sampleRound(round, at(60));
		expect(sample.map(d => d.state)).toEqual(["eliminated", "normal", "winner", "normal"]);
		expect(sample[2].position).toEqual([10, 0, 1]); // held at the final keyframe
	});

	it("stops drawing a die once it has fallen out of the arena", () => {
		const fallen = [0, 0, FALLEN_BELOW - 1, 1, 0, 0, 0];
		const frames = [FRAMES[0], [fallen, ...FRAMES[1].slice(1)]];
		const round = playing({
			dice: makeDiceRound({ keyframeHz: 2, keyframes: frames, thrownAt: [0, 0, 0, 0], duration: 1 })
		});
		expect(sampleRound(round, at(0.1)).map(d => d.visible)).toEqual([true, true, true, true]);
		expect(sampleRound(round, at(0.5)).map(d => d.visible)).toEqual([false, true, true, true]);
	});

	it("leaves everyone unmarked while the dice are still moving", () => {
		expect(sampleRound(playing(), at(0.5)).every(d => d.state === "normal")).toBe(true);
	});
});
