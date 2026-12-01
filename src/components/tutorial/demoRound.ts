import { FACE_NORMALS, FACE_NUMBERS } from "@components/dice-scene/dieGeometry";
import type { Colour, DiceResult, DiceRound, Quat, Vec3 } from "@type/api";
import { DIE_RADIUS_CM } from "@utils/playback";

// Two scripted rounds for the tutorial, so the lesson plays on the real board with the real dice. Presentation only
// (nothing is bet or settled): KNOCKOUT_ROUND throws the purple die hard and flat across the arena and off the far
// edge; SCORE_ROUND then drops the other three slowly, red last. The numbers shown are the faces the dice really show.

const HZ = 20;
const DROP_HEIGHT = 14;
const BOUNCE_HEIGHT = 1.4;
const TUMBLE_RAD = 2.4;
/** Inradius ÷ circumradius of a regular icosahedron: how high a die's centre sits when resting on a face. */
const REST_HEIGHT = 0.7947 * DIE_RADIUS_CM["physics-v2"];
const ARENA_RADIUS = 20;

/** A slow drop: seconds in the air, then in a bounce. A die has landed `LAND_S` after it is thrown. */
const FALL_S = 0.8;
const BOUNCE_S = 0.3;
export const LAND_S = FALL_S + BOUNCE_S;

interface Spot {
	colour: Colour;
	face: number;
	/** cm from the centre and the compass angle (deg) it comes to rest at. */
	distance: number;
	angle: number;
}

/** In red, green, blue, purple order. Red's 20 far out beats blue's 5 in the middle; purple is thrown off the arena. */
const SPOTS: Spot[] = [
	{ colour: "red", face: 20, distance: 12, angle: 200 },
	{ colour: "green", face: 11, distance: 8, angle: 35 },
	{ colour: "blue", face: 5, distance: 0, angle: 0 },
	{ colour: "purple", face: 15, distance: 22, angle: 0 }
];
const [RED, GREEN, BLUE, PURPLE] = [0, 1, 2, 3];

type Q = [number, number, number, number];

const mul = (a: Q, b: Q): Q => [
	a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
	a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
	a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
	a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]
];
const norm = (q: Q): Q => {
	const n = Math.hypot(...q);
	return q.map(x => x / n) as Q;
};
const nlerp = (a: Q, b: Q, t: number): Q => norm(a.map((x, i) => x + (b[i] - x) * t) as Q);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const about = (axis: 0 | 1 | 2, rad: number): Q => {
	const q: Q = [Math.cos(rad / 2), 0, 0, 0];
	q[axis + 1] = Math.sin(rad / 2);
	return q;
};

/** The orientation that leaves `face` pointing up, turned about the vertical by `yaw`. */
export function faceUp(face: number, yaw: number): Quat {
	const [x, y, z] = FACE_NORMALS[FACE_NUMBERS.indexOf(face)];
	// Shortest rotation from the face normal to +z: axis n × z, w = 1 + n·z.
	const align = norm([1 + z, y, -x, 0]);
	return mul(about(2, yaw), align);
}

const restingXY = (spot: Spot): [number, number] => {
	const rad = (spot.angle * Math.PI) / 180;
	return [Math.cos(rad) * spot.distance, Math.sin(rad) * spot.distance];
};

/** A slow throw: drops from above with a tumble, bounces once, comes to rest. */
function dropPose(spot: Spot, index: number, s: number): number[] {
	const [x, y] = restingXY(spot);
	const final = faceUp(spot.face, index * 1.7) as Q;
	if (s < FALL_S) {
		const u = s / FALL_S;
		const tumble = mul(about(0, TUMBLE_RAD), final);
		return [x, lerp(y - 10, y, u), REST_HEIGHT + DROP_HEIGHT * (1 - u * u), ...nlerp(tumble, final, u)];
	}
	const u = Math.min((s - FALL_S) / BOUNCE_S, 1);
	return [x, y, REST_HEIGHT + BOUNCE_HEIGHT * 4 * u * (1 - u), ...final];
}

/** A hard, flat throw from beside the arena: skips across at speed, off the far edge, and falls out of play. */
function strikePose(spot: Spot, _index: number, s: number): number[] {
	const edge = (ARENA_RADIUS + 24) / 42;
	const x = -24 + 42 * s;
	const z =
		s < 0.2
			? REST_HEIGHT + 4 * (1 - s / 0.2)
			: s < edge
				? REST_HEIGHT + 1.3 * Math.abs(Math.sin((Math.PI * (s - 0.2)) / 0.3)) * (1 - (s - 0.2) / 1.2)
				: REST_HEIGHT - 80 * (s - edge) ** 2;
	return [x, -6 + 4 * s, z, ...mul(about(1, -18 * s), faceUp(spot.face, 0.5) as Q)];
}

const resting = (spot: Spot, index: number) => dropPose(spot, index, FALL_S + BOUNCE_S);

interface Throw {
	/** Seconds after the round starts; omitted = not thrown in this round. */
	at?: number;
	pose: (spot: Spot, index: number, s: number) => number[];
}

function build(throws: Throw[], duration: number, winners: Colour[]): DiceRound {
	const frames = Array.from({ length: duration * HZ + 1 }, (_, f) =>
		SPOTS.map((spot, i) => {
			const t = throws[i];
			return t.at === undefined ? resting(spot, i) : t.pose(spot, i, Math.max(0, f / HZ - t.at));
		})
	);
	const last = frames.at(-1)!;
	const dice: DiceResult[] = SPOTS.map((spot, i) => ({
		colour: spot.colour,
		face: spot.face,
		distance: spot.distance,
		eliminated: i === PURPLE,
		score: i === PURPLE ? null : spot.face - spot.distance,
		position: last[i].slice(0, 3) as Vec3,
		orientation: last[i].slice(3) as Quat
	}));
	return {
		version: "physics-v2",
		order: throws
			.flatMap((t, i) => (t.at === undefined ? [] : [{ at: t.at, colour: SPOTS[i].colour }]))
			.sort((a, b) => a.at - b.at)
			.map(t => t.colour),
		dice,
		winners,
		keyframeHz: HZ,
		keyframes: frames,
		thrownAt: throws.map(t => t.at ?? Infinity),
		duration
	};
}

/** Purple alone, thrown hard and flat across the arena and over the far edge. */
export const KNOCKOUT_ROUND = build(
	SPOTS.map((_, i) => (i === PURPLE ? { at: 0, pose: strikePose } : { pose: dropPose })),
	2,
	[]
);

/** The other three, slowly: green, then blue, then red last — red 20 − 12 = 8 wins. */
export const SCORE_ROUND = build(
	SPOTS.map((_, i) => ({ at: { [GREEN]: 0.3, [BLUE]: 1.5, [RED]: 2.7 }[i], pose: dropPose })),
	4.2,
	["red"]
);
