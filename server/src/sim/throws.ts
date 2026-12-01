// Throw order and per-die throw parameters, all drawn from the provably-fair byte stream. Start positions are fixed
// and equal every round (90° apart); only power, aim, lift, spin and orientation vary. No trig: directions come from
// rejection sampling and sqrt, so the draw is exactly reproducible anywhere.

import { type Colour, COLOURS, PHYSICS_V1, type PhysicsConfig, type ThrowKind, type ThrowStyle } from "./config.ts";
import { norm, type Quat, type Vec3 } from "./math.ts";
import { rollInt, shuffle } from "../rng.ts";

export interface Throw {
	colour: Colour;
	position: Vec3;
	velocity: Vec3;
	angularVelocity: Vec3;
	orientation: Quat;
	/** Aimed throws (a version with a `throwStyle`) only: */
	kind?: ThrowKind;
	/** Where a lob or a roll to the middle lands, cm from the centre. */
	aim?: [number, number];
	/** 0..1: which die on the board a strike goes for (resolved at launch, when the board is known). */
	pick?: number;
	/** Upward speed, cm/s. */
	lift?: number;
	/** −1..1: where in the aiming error band the throw falls. */
	spread?: number;
}

/** How a die was actually thrown: a strike with nothing on the board yet to hit becomes a roll to the middle. */
export interface ThrowInfo {
	colour: Colour;
	kind: ThrowKind;
	/** The die a strike was aimed at. */
	target?: Colour;
}

/**
 * Velocity that lands a die thrown from `from` on `to`, going up at `lift`. `spread` (−1..1) moves the horizontal speed
 * within ±`error` of the exact one, so an aimed throw can still miss a little.
 */
export function aimedVelocity(
	from: Vec3,
	to: readonly number[],
	lift: number,
	spread: number,
	error: number,
	gravity: number
): Vec3 {
	const dx = to[0] - from[0];
	const dy = to[1] - from[1];
	const distance = Math.hypot(dx, dy);
	const flight = (lift + Math.sqrt(lift * lift + 2 * gravity * from[2])) / gravity;
	const speed = (distance / flight) * (1 + error * spread);
	return [(dx / distance) * speed, (dy / distance) * speed, lift];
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

/** Aimed throws: a kind per throw (drawn from the seed), then a flight that lands on its target. */
function drawAimedThrows(stream: Generator<number>, cfg: PhysicsConfig, style: ThrowStyle) {
	const order = shuffle(stream, [...COLOURS]);
	const throws = order.map((colour): Throw => {
		const position = startPosition(colour, cfg);
		const [ax, ay] = ball(stream, 2);
		const aim: [number, number] = [ax * cfg.aimRadius, ay * cfg.aimRadius];
		const liftAt = between(stream, [0, 1]);
		const spread = signed(stream);
		const pick = between(stream, [0, 1]);
		const roll = between(stream, [0, 1]);
		const kind: ThrowKind = roll < style.lob ? "lob" : roll < style.lob + style.drive ? "drive" : "strike";
		const [loLift, hiLift] = style.lift[kind];
		const lift = loLift + (hiLift - loLift) * liftAt;
		const [sx, sy, sz] = ball(stream, 3);
		const [qw, qx, qy, qz] = ball(stream, 4);
		const qn = 1 / Math.sqrt(qw * qw + qx * qx + qy * qy + qz * qz);
		return {
			colour,
			position,
			// A strike is re-aimed at launch; until then it is thrown at the middle like the rest.
			velocity: aimedVelocity(position, aim, lift, spread, style.error[kind], cfg.gravity),
			angularVelocity: [sx * cfg.maxSpin, sy * cfg.maxSpin, sz * cfg.maxSpin],
			orientation: [qw * qn, qx * qn, qy * qn, qz * qn],
			kind,
			aim,
			pick,
			lift,
			spread
		};
	});
	return { order, throws };
}

/** Draws the throwing order, then one throw per colour in that order. */
export function drawThrows(stream: Generator<number>, cfg: PhysicsConfig = PHYSICS_V1) {
	if (cfg.throwStyle) return drawAimedThrows(stream, cfg, cfg.throwStyle);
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
