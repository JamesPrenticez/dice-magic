// Minimal vec3/quaternion helpers for the dice simulation. Only + - * / and
// Math.sqrt are used (all IEEE-exact), never trig, so results are bit-identical
// on any platform running the same code (DICE-MAGIC-SPEC §6 determinism).

export type Vec3 = [number, number, number];
/** Unit quaternion [w, x, y, z]. */
export type Quat = [number, number, number, number];

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
export const len = (a: Vec3): number => Math.sqrt(dot(a, a));
export const norm = (a: Vec3): Vec3 => mul(a, 1 / len(a));

export function qmul(a: Quat, b: Quat): Quat {
	return [
		a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
		a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
		a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
		a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]
	];
}

/** Rotate `v` by unit quaternion `q`. */
export function qrot(q: Quat, v: Vec3): Vec3 {
	const [w, x, y, z] = q;
	const tx = 2 * (y * v[2] - z * v[1]);
	const ty = 2 * (z * v[0] - x * v[2]);
	const tz = 2 * (x * v[1] - y * v[0]);
	return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

/** Advance orientation `q` by angular velocity `w` (world frame) over `dt`; returns a renormalised quaternion. */
export function qIntegrate(q: Quat, w: Vec3, dt: number): Quat {
	const d = qmul([0, w[0], w[1], w[2]], q);
	const h = 0.5 * dt;
	const w0 = q[0] + d[0] * h;
	const x0 = q[1] + d[1] * h;
	const y0 = q[2] + d[2] * h;
	const z0 = q[3] + d[3] * h;
	const inv = 1 / Math.sqrt(w0 * w0 + x0 * x0 + y0 * y0 + z0 * z0);
	return [w0 * inv, x0 * inv, y0 * inv, z0 * inv];
}
