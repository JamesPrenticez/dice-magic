// Turns a round's recorded keyframes into what the scene should show right now. Pure: no Three.js, no DOM, no
// store — the caller passes the round and the clock, so it is trivially testable. The client only replays what the
// server simulated; it never re-simulates (DICE-MAGIC-SPEC §7). Each bet is its own round, replayed on the local
// clock from the moment the server answered.

import type { Colour, Round } from "@type/api";

/** A round plus when (local ms) its replay started. */
export type PlayedRound = Round & { startedAt: number; announceMs?: number };

export type Stage = "announcing" | "playing" | "results";

/** The throwing order is announced for this long before the first die moves. */
export const ANNOUNCE_MS = 2000;

/** A solo bet has nobody to sync with, so the announcement is brief: the dice start rolling almost at once. */
export const SOLO_ANNOUNCE_MS = 700;

const announceOf = (round: PlayedRound): number => round.announceMs ?? ANNOUNCE_MS;

export type DieState = "normal" | "winner" | "eliminated";

/**
 * How big the die is drawn (circumradius, cm) for each physics version a round can carry. V1's is the size it was always
 * drawn at (its simulated die is smaller); V2's matches its simulated die, a real D20's size.
 */
export const DIE_RADIUS_CM: Record<string, number> = { "physics-v1": 1.8, "physics-v2": 2 };
const DEFAULT_DIE_RADIUS_CM = DIE_RADIUS_CM["physics-v1"];

export interface DiePose {
	/** [x, y, z] in cm, sim frame (z up). */
	position: [number, number, number];
	/** [w, x, y, z]. */
	quaternion: [number, number, number, number];
}

export interface DieSample extends DiePose {
	/** False until the die is thrown, and whenever there is nothing to show. */
	visible: boolean;
	/** Winner / eliminated marking — only once the round is in results. */
	state: DieState;
	/** Circumradius to draw the die at, cm. */
	radius: number;
}

/** A die that has fallen this far (cm) below the floor has left play; it is no longer drawn. */
export const FALLEN_BELOW = -30;

const HIDDEN: DieSample = {
	position: [0, 0, 0],
	quaternion: [1, 0, 0, 0],
	visible: false,
	state: "normal",
	radius: DEFAULT_DIE_RADIUS_CM
};

/**
 * Poses every die at `seconds` into the playback: positions blend linearly, orientations along the short arc
 * (normalised lerp — at 30 Hz the steps are small enough that it is indistinguishable from slerp). Holds the first
 * and last keyframes outside the recorded range.
 */
export function interpolateFrames(frames: number[][][], hz: number, seconds: number): DiePose[] {
	const at = Math.min(Math.max(seconds * hz, 0), frames.length - 1);
	const i0 = Math.floor(at);
	const i1 = Math.min(i0 + 1, frames.length - 1);
	const t = at - i0;
	return frames[i0].map((a, die) => {
		const b = frames[i1][die];
		const position = [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * t) as DiePose["position"];
		// q and −q are the same rotation: flip b into a's hemisphere so the blend takes the short way.
		const sign = a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6] < 0 ? -1 : 1;
		const q = [3, 4, 5, 6].map(k => a[k] + (sign * b[k] - a[k]) * t);
		const n = Math.hypot(q[0], q[1], q[2], q[3]);
		return { position, quaternion: q.map(x => x / n) as DiePose["quaternion"] };
	});
}

/** Seconds since the dice started moving; negative during the announcement. */
export function playbackSeconds(round: PlayedRound, nowMs: number): number {
	return (nowMs - round.startedAt - announceOf(round)) / 1000;
}

/** Where the replay is: announcing the throwing order, dice in motion, or finished. */
export function stageOf(round: PlayedRound, nowMs: number): Stage {
	const seconds = playbackSeconds(round, nowMs);
	return seconds < 0 ? "announcing" : seconds < round.dice.duration ? "playing" : "results";
}

/** Local ms at which the replay ends and the round can be settled. */
export const endsAt = (round: PlayedRound): number => round.startedAt + announceOf(round) + round.dice.duration * 1000;

/** How the player's bet came out: a win, a loss, or a refund when every die was eliminated; null for a spectator. */
export function betResult({ colour, dice }: Pick<Round, "colour" | "dice">): "won" | "lost" | "refunded" | null {
	if (!colour) return null;
	if (dice.winners.length === 0) return "refunded";
	return (dice.winners as Colour[]).includes(colour) ? "won" : "lost";
}

/** What each die (in red, green, blue, purple order) looks like at `nowMs`. */
export function sampleRound(round: PlayedRound | null, nowMs: number): DieSample[] {
	if (!round) return [0, 1, 2, 3].map(() => HIDDEN);

	const { dice } = round;
	const seconds = playbackSeconds(round, nowMs);
	const poses = interpolateFrames(dice.keyframes, dice.keyframeHz, seconds);
	const done = stageOf(round, nowMs) === "results";
	const radius = DIE_RADIUS_CM[dice.version] ?? DEFAULT_DIE_RADIUS_CM;
	return poses.map((pose, die) => {
		const result = dice.dice[die];
		const state: DieState = !done
			? "normal"
			: result?.eliminated
				? "eliminated"
				: result && dice.winners.includes(result.colour)
					? "winner"
					: "normal";
		return { ...pose, visible: seconds >= dice.thrownAt[die] && pose.position[2] > FALLEN_BELOW, state, radius };
	});
}
