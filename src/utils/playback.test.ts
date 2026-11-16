import { describe, expect, it } from "vitest";

import { makeOutcome, makePlayback, makeRound } from "@utils/roundFixtures";

import { FALLEN_BELOW, interpolateFrames, playbackSeconds, sampleRound } from "./playback";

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

	it("takes the short way round when the two quaternions have opposite signs", () => {
		const flipped = [FRAMES[0], [[0, 0, 1, -1, 0, 0, 0], ...FRAMES[0].slice(1)]];
		const { quaternion } = interpolateFrames(flipped, 2, 0.25)[0];
		expect(Math.abs(quaternion[0])).toBeCloseTo(1, 10); // same rotation, not a spin through the long arc
	});

	it("holds the last keyframe once past the end, and the first before the start", () => {
		expect(interpolateFrames(FRAMES, 2, 99)[0].position).toEqual([10, 0, 1]);
		expect(interpolateFrames(FRAMES, 2, -5)[0].position).toEqual([0, 0, 1]);
	});

	it("copes with a single keyframe", () => {
		expect(interpolateFrames([FRAMES[0]], 2, 3)[2].position).toEqual([0, 0, 1]);
	});
});

describe("playbackSeconds", () => {
	it("is how long ago the dice started moving, by the server's clock", () => {
		const round = makeRound({ phase: "playing", playbackStartsAt: 5_000, playback: makePlayback() });
		expect(playbackSeconds(round, 7_500)).toBe(2.5);
	});

	it("is negative during the announcement before the first throw", () => {
		const round = makeRound({ phase: "playing", playbackStartsAt: 5_000, playback: makePlayback() });
		expect(playbackSeconds(round, 4_000)).toBe(-1);
	});

	it("is null with nothing to play back", () => {
		expect(playbackSeconds(null, 0)).toBeNull();
		expect(playbackSeconds(makeRound(), 0)).toBeNull();
	});
});

describe("sampleRound", () => {
	const playing = (overrides = {}) =>
		makeRound({
			phase: "playing",
			playbackStartsAt: 1_000,
			playback: makePlayback({ keyframeHz: 2, keyframes: FRAMES, thrownAt: [0, 0.2, 0.4, 5], duration: 1 }),
			outcome: makeOutcome(["blue"]),
			...overrides
		});

	it("shows nothing while betting is open, or before the round has anything to show", () => {
		expect(sampleRound(null, 0).every(d => !d.visible)).toBe(true);
		expect(sampleRound(makeRound({ phase: "betting" }), 0).every(d => !d.visible)).toBe(true);
	});

	it("shows each die only from the moment it is thrown", () => {
		const visible = (s: number) => sampleRound(playing(), 1_000 + s * 1000).map(d => d.visible);
		expect(visible(-1)).toEqual([false, false, false, false]); // announcement
		expect(visible(0.1)).toEqual([true, false, false, false]);
		expect(visible(0.3)).toEqual([true, true, false, false]);
		expect(visible(0.5)).toEqual([true, true, true, false]); // the fourth waits until t = 5
	});

	it("poses visible dice from the keyframes at the elapsed time", () => {
		const [red] = sampleRound(playing(), 1_000 + 250);
		expect(red.position).toEqual([5, 0, 1]);
	});

	it("marks the winners and the eliminated once the round is in results", () => {
		const outcome = {
			...makeOutcome(["blue"]),
			dice: (["red", "green", "blue", "purple"] as const).map(colour => ({
				colour,
				face: 1,
				distance: 1,
				eliminated: colour === "red",
				score: colour === "red" ? null : 5,
				position: [0, 0, 0] as [number, number, number],
				orientation: [1, 0, 0, 0] as [number, number, number, number]
			}))
		};
		const sample = sampleRound(playing({ phase: "results", outcome }), 1_000 + 60_000);
		expect(sample.map(d => d.state)).toEqual(["eliminated", "normal", "winner", "normal"]);
		expect(sample[2].position).toEqual([10, 0, 1]); // held at the final keyframe
	});

	it("stops drawing a die once it has fallen out of the arena", () => {
		const fallen = [0, 0, FALLEN_BELOW - 1, 1, 0, 0, 0];
		const frames = [FRAMES[0], [fallen, ...FRAMES[1].slice(1)]];
		const round = playing({
			playback: makePlayback({ keyframeHz: 2, keyframes: frames, thrownAt: [0, 0, 0, 0], duration: 1 })
		});
		const early = sampleRound(round, 1_000 + 100).map(d => d.visible);
		const late = sampleRound(round, 1_000 + 500).map(d => d.visible);
		expect(early).toEqual([true, true, true, true]);
		expect(late).toEqual([false, true, true, true]);
	});

	it("leaves everyone unmarked while the dice are still moving", () => {
		const sample = sampleRound(playing(), 1_000 + 500);
		expect(sample.every(d => d.state === "normal")).toBe(true);
	});
});
