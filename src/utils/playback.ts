// Turns the server's recorded keyframes into what the scene should show right now. Pure: no Three.js, no DOM, no
// store — the caller passes the round and the server-corrected clock, so it is trivially testable. The client only
// replays what the server simulated; it never re-simulates (DICE-MAGIC-SPEC §7).

import type { RoundSnapshot } from "@type/api";

export type DieState = "normal" | "winner" | "eliminated";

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
}

/** A die that has fallen this far (cm) below the floor has left play; it is no longer drawn. */
export const FALLEN_BELOW = -30;

const HIDDEN: DieSample = { position: [0, 0, 0], quaternion: [1, 0, 0, 0], visible: false, state: "normal" };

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

/** Seconds since the dice started moving, by the server's clock; negative during the announcement, null if there is
 *  no playback to follow. */
export function playbackSeconds(round: RoundSnapshot | null, serverNowMs: number): number | null {
	if (!round?.playback || round.playbackStartsAt === undefined) return null;
	return (serverNowMs - round.playbackStartsAt) / 1000;
}

/** What each die (in red, green, blue, purple order) looks like at `serverNowMs`. */
export function sampleRound(round: RoundSnapshot | null, serverNowMs: number): DieSample[] {
	const seconds = playbackSeconds(round, serverNowMs);
	if (!round?.playback || seconds === null || round.phase === "betting") return [0, 1, 2, 3].map(() => HIDDEN);

	const { playback, outcome } = round;
	const poses = interpolateFrames(playback.keyframes, playback.keyframeHz, seconds);
	const done = round.phase === "results";
	return poses.map((pose, die) => {
		const colour = outcome?.dice[die]?.colour;
		const state: DieState = !done
			? "normal"
			: outcome?.dice[die]?.eliminated
				? "eliminated"
				: colour && outcome?.winners.includes(colour)
					? "winner"
					: "normal";
		return { ...pose, visible: seconds >= playback.thrownAt[die] && pose.position[2] > FALLEN_BELOW, state };
	});
}
