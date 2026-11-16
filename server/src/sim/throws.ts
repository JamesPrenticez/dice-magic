// Throw order and per-die throw parameters, all drawn from the provably-fair byte stream. Start positions are fixed
// and equal every round (90° apart); only power, aim, lift, spin and orientation vary. No trig: directions come from
// rejection sampling and sqrt, so the draw is exactly reproducible anywhere.

import { type Colour, COLOURS, PHYSICS_V1, type PhysicsConfig } from "./config.ts";
import { norm, type Quat, type Vec3 } from "./math.ts";
import { rollInt, shuffle } from "../rng.ts";

export interface Throw {
	colour: Colour;
	position: Vec3;
	velocity: Vec3;
	angularVelocity: Vec3;
	orientation: Quat;
}

const RES = 1_000_000;
/** Uniform in [-1, 1). */
const signed = (stream: Generator<number>) => (rollInt(stream, RES) / RES) * 2 - 1;
/** Uniform in [lo, hi). */
const between = (stream: Generator<number>, [lo, hi]: readonly [number, number] | readonly number[]) =>
	lo + ((hi - lo) * rollInt(stream, RES)) / RES;

/** Fixed start position for a colour: radius `startRadius` at 0°, 90°, 180°, 270°. */
export function startPosition(colour: Colour, cfg: PhysicsConfig = PHYSICS_V1): Vec3 {
	const r = cfg.startRadius;
	return [
		[r, 0, cfg.startHeight] as Vec3,
		[0, r, cfg.startHeight] as Vec3,
		[-r, 0, cfg.startHeight] as Vec3,
		[0, -r, cfg.startHeight] as Vec3
	][COLOURS.indexOf(colour)];
}

/** Random point in the unit ball (rejection sampling, `dim` = 2 | 3 | 4). */
function ball(stream: Generator<number>, dim: number): number[] {
	for (;;) {
		const p = Array.from({ length: dim }, () => signed(stream));
		const sq = p.reduce((s, x) => s + x * x, 0);
		if (sq <= 1 && sq > 1e-4) return p;
	}
}

/** Draws the throwing order, then one throw per colour in that order. */
export function drawThrows(stream: Generator<number>, cfg: PhysicsConfig = PHYSICS_V1) {
	const order = shuffle(stream, [...COLOURS]);
	const throws = order.map((colour): Throw => {
		const position = startPosition(colour, cfg);
		const [ax, ay] = ball(stream, 2);
		const dir = norm([ax * cfg.aimRadius - position[0], ay * cfg.aimRadius - position[1], 0]);
		const speed = between(stream, cfg.speed);
		const lift = between(stream, cfg.liftSpeed);
		const [sx, sy, sz] = ball(stream, 3);
		const [qw, qx, qy, qz] = ball(stream, 4);
		const qn = 1 / Math.sqrt(qw * qw + qx * qx + qy * qy + qz * qz);
		return {
			colour,
			position,
			velocity: [dir[0] * speed, dir[1] * speed, lift],
			angularVelocity: [sx * cfg.maxSpin, sy * cfg.maxSpin, sz * cfg.maxSpin],
			orientation: [qw * qn, qx * qn, qy * qn, qz * qn]
		};
	});
	return { order, throws };
}
