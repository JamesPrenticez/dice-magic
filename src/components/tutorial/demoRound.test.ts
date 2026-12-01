import { expect, it } from "vitest";

import { FACE_NORMALS, FACE_NUMBERS } from "@components/dice-scene/dieGeometry";
import { sampleRound } from "@utils/playback";

import { faceUp, KNOCKOUT_ROUND, SCORE_ROUND } from "./demoRound";

/** The z component of `v` turned by the unit quaternion `q` [w, x, y, z]. */
const upAfter = ([w, x, y, z]: number[], [vx, vy, vz]: number[]) =>
	2 * (x * z - w * y) * vx + 2 * (y * z + w * x) * vy + (1 - 2 * (x * x + y * y)) * vz;

const played = (dice: typeof SCORE_ROUND) => ({ active: false, dice, startedAt: 0, announceMs: 0 });
const visible = (dice: typeof SCORE_ROUND, ms: number) => sampleRound(played(dice), ms).map(d => d.visible);

it("faceUp leaves every face pointing straight up", () => {
	for (const [i, face] of FACE_NUMBERS.entries()) expect(upAfter(faceUp(face, 1.3), FACE_NORMALS[i])).toBeCloseTo(1);
});

it("the scored dice rest with their scripted face up, and the scores are face − distance", () => {
	for (const die of SCORE_ROUND.dice.filter(d => !d.eliminated)) {
		expect(die.score).toBe(die.face - die.distance);
		expect(upAfter(die.orientation, FACE_NORMALS[FACE_NUMBERS.indexOf(die.face)])).toBeCloseTo(1);
	}
	expect(SCORE_ROUND.winners).toEqual(["red"]);
});

it("the knock-out throws only purple, and it is gone off the edge by the end", () => {
	expect(visible(KNOCKOUT_ROUND, 500)).toEqual([false, false, false, true]);
	expect(visible(KNOCKOUT_ROUND, 2000)).toEqual([false, false, false, false]);
});

it("the other three are thrown slowly, one at a time, red last", () => {
	expect(visible(SCORE_ROUND, 1000)).toEqual([false, true, false, false]);
	expect(visible(SCORE_ROUND, 2000)).toEqual([false, true, true, false]);
	expect(visible(SCORE_ROUND, 3000)).toEqual([true, true, true, false]);
});
