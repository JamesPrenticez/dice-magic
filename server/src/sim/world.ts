// Fixed-step rigid-body world for four D20s on a wall-less disc floor. Semi-implicit Euler, quaternion rotation,
// vertex-vs-floor contacts, SAT convex-hull dice-dice contacts, sequential impulses with Coulomb friction. Everything
// iterates in fixed index order; no Math.random, no trig, no unordered collections — same input, same bits out.

import { type Colour, COLOURS, PHYSICS_V1, type PhysicsConfig } from "./config.ts";
import { buildD20, type D20, topFace } from "./d20.ts";
import { add, cross, dot, len, mul, norm, qIntegrate, qrot, type Quat, sub, type Vec3 } from "./math.ts";
import { aimedVelocity, type Throw, type ThrowInfo } from "./throws.ts";

interface Body {
	pos: Vec3;
	vel: Vec3;
	q: Quat;
	w: Vec3;
	thrown: boolean;
	/** Has touched the floor at least once — elimination by radius only applies after this. */
	landed: boolean;
	eliminated: boolean;
	/** Eliminated and fallen out of play. */
	frozen: boolean;
	/** Pose when it last moved appreciably, and how many steps it has stayed within the settle tolerance of it. */
	refPos: Vec3;
	refQ: Quat;
	calmSteps: number;
	// World-space cache, refreshed each step for dice in play.
	wv: Vec3[];
	wFaceAxes: Vec3[];
	wEdgeAxes: Vec3[];
}

interface Contact {
	a: Body | null; // null = the floor
	b: Body;
	point: Vec3;
	/** Unit normal pointing from a to b. */
	n: Vec3;
	depth: number;
	ra: Vec3;
	rb: Vec3;
	t1: Vec3;
	t2: Vec3;
	kn: number;
	kt1: number;
	kt2: number;
	bounce: number;
	accN: number;
	accT1: number;
	accT2: number;
}

export interface FinalDie {
	position: Vec3;
	orientation: Quat;
	/** Number facing up. */
	face: number;
	eliminated: boolean;
}

/** A die sent off the edge by another: `by` hit `victim` hard, and `victim` was out within KNOCKOUT_SECONDS. */
export interface Knockout {
	by: Colour;
	victim: Colour;
	/** Seconds into the round the victim went out, to 0.01. */
	at: number;
}

/** A die-die contact at least this hard (summed impulse, mass 1) counts as a hit. */
const HIT_IMPULSE = 2;
/** A victim out within this long of the last hit was knocked out by it. */
const KNOCKOUT_SECONDS = 0.25;

export interface WorldResult {
	/** keyframes[frame][colourIndex] = [x, y, z, qw, qx, qy, qz], quantised to 1e-4. */
	keyframes: number[][][];
	finals: FinalDie[];
	/** Seconds each colour was thrown at (index = COLOURS order). */
	thrownAt: number[];
	/** Sim seconds elapsed. */
	duration: number;
	timedOut: boolean;
	/** How each die was thrown, in throwing order. Empty for a version that throws at random. */
	thrown: ThrowInfo[];
	/** Dice knocked out of the arena by another die, in the order it happened. */
	knockouts: Knockout[];
}

const d20Cache = new Map<number, D20>();
export function d20For(radius: number): D20 {
	let d = d20Cache.get(radius);
	if (!d) d20Cache.set(radius, (d = buildD20(radius)));
	return d;
}

const q4 = (x: number) => Math.round(x * 1e4) / 1e4;

function refresh(b: Body, geo: D20) {
	b.wv = geo.vertices.map(v => add(b.pos, qrot(b.q, v)));
}

/** The rotated SAT axes — only a pair of dice close enough to touch needs them. */
function refreshAxes(b: Body, geo: D20) {
	b.wFaceAxes = geo.faceAxes.map(i => qrot(b.q, geo.faces[i].normal));
	b.wEdgeAxes = geo.edgeAxes.map(e => qrot(b.q, e));
}

function interval(points: Vec3[], axis: Vec3): [number, number] {
	let lo = Infinity;
	let hi = -Infinity;
	for (const p of points) {
		const d = dot(p, axis);
		if (d < lo) lo = d;
		if (d > hi) hi = d;
	}
	return [lo, hi];
}

/** Closest point between two infinite lines (p1 + s·d1, p2 + t·d2); midpoint of the two feet. */
function lineMidpoint(p1: Vec3, d1: Vec3, p2: Vec3, d2: Vec3): Vec3 | null {
	const r = sub(p1, p2);
	const a = dot(d1, d1);
	const e = dot(d2, d2);
	const b = dot(d1, d2);
	const c = dot(d1, r);
	const f = dot(d2, r);
	const den = a * e - b * b;
	if (den < 1e-12) return null;
	const s = (b * f - c * e) / den;
	const t = (a * f - b * c) / den;
	return mul(add(add(p1, mul(d1, s)), add(p2, mul(d2, t))), 0.5);
}

type Axis = { n: Vec3; overlap: number; kind: "faceA" | "faceB" | "edge"; ei?: number; ej?: number };

/** SAT between two dice; returns contact points (normal a→b) or [] when separated. */
function collideDice(A: Body, B: Body, geo: D20): { points: Vec3[]; n: Vec3; depth: number }[] {
	const d = sub(B.pos, A.pos);
	let best: (Axis & { score: number }) | null = null;

	const test = (axis: Vec3, kind: Axis["kind"], bias: number, ei?: number, ej?: number): boolean => {
		const [loA, hiA] = interval(A.wv, axis);
		const [loB, hiB] = interval(B.wv, axis);
		const overlap = Math.min(hiA - loB, hiB - loA);
		if (overlap <= 0) return false;
		const score = overlap * bias;
		if (!best || score < best.score) {
			const flip = dot(axis, d) < 0;
			best = { n: flip ? mul(axis, -1) : axis, overlap, kind, ei, ej, score };
		}
		return true;
	};

	for (const ax of A.wFaceAxes) if (!test(ax, "faceA", 1)) return [];
	for (const ax of B.wFaceAxes) if (!test(ax, "faceB", 1)) return [];
	for (let i = 0; i < A.wEdgeAxes.length; i++) {
		for (let j = 0; j < B.wEdgeAxes.length; j++) {
			const x = cross(A.wEdgeAxes[i], B.wEdgeAxes[j]);
			const l = len(x);
			if (l < 1e-6) continue;
			if (!test(mul(x, 1 / l), "edge", 1.05, i, j)) return [];
		}
	}
	const hit = best as (Axis & { score: number }) | null;
	if (!hit) return [];

	const { n, overlap, kind } = hit;
	const points: Vec3[] = [];
	if (kind === "faceA") {
		const top = interval(A.wv, n)[1];
		for (const v of B.wv) if (top - dot(v, n) > 0) points.push(v);
	} else if (kind === "faceB") {
		const bottom = interval(B.wv, n)[0];
		for (const v of A.wv) if (dot(v, n) - bottom > 0) points.push(v);
	} else {
		// The extreme edge of each die along the contact normal, among the edges parallel to the winning axes.
		const pick = (body: Body, axisIdx: number, sign: number): [Vec3, Vec3] => {
			let bestE: [Vec3, Vec3] | null = null;
			let bestP = -Infinity;
			for (const [i, j] of geo.edges) {
				const e = sub(body.wv[j], body.wv[i]);
				if (Math.abs(dot(norm(e), body.wEdgeAxes[axisIdx])) < 0.999) continue;
				const p = sign * dot(mul(add(body.wv[i], body.wv[j]), 0.5), n);
				if (p > bestP) {
					bestP = p;
					bestE = [body.wv[i], norm(e)];
				}
			}
			return bestE as [Vec3, Vec3];
		};
		const [pa, da] = pick(A, hit.ei as number, 1);
		const [pb, db] = pick(B, hit.ej as number, -1);
		points.push(lineMidpoint(pa, da, pb, db) ?? mul(add(A.pos, B.pos), 0.5));
	}
	return points.length ? [{ points, n, depth: overlap }] : [];
}

function tangents(n: Vec3): [Vec3, Vec3] {
	const t1 = norm(cross(n, Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
	return [t1, cross(n, t1)];
}

export function runWorld(throws: Throw[], cfg: PhysicsConfig = PHYSICS_V1): WorldResult {
	const geo = d20For(cfg.diceRadius);
	const invI = 1 / geo.inertia;
	const { dt } = cfg;
	const stepsPerThrow = Math.round(cfg.throwInterval / dt);
	const settleSteps = Math.round(cfg.settleSeconds / dt);
	const maxSteps = Math.round(cfg.maxSeconds / dt);
	// 1 − |q·q₀| ≈ θ²/8 for a turn of θ radians.
	const settleTurn = (cfg.settleRotation * cfg.settleRotation) / 8;
	const arenaSq = cfg.arenaRadius * cfg.arenaRadius;

	const throwOf = COLOURS.map(c => throws.findIndex(t => t.colour === c));
	const bodies: Body[] = COLOURS.map((_, ci) => {
		const t = throws[throwOf[ci]];
		return {
			pos: [...t.position],
			vel: [0, 0, 0],
			q: [...t.orientation],
			w: [0, 0, 0],
			thrown: false,
			landed: false,
			eliminated: false,
			frozen: false,
			refPos: [...t.position],
			refQ: [...t.orientation],
			calmSteps: 0,
			wv: [],
			wFaceAxes: [],
			wEdgeAxes: []
		};
	});

	const thrown: ThrowInfo[] = [];
	const knockouts: Knockout[] = [];
	/** The last hard die-die contact on each die (by COLOURS index): who hit it, and when. */
	const lastHit: ({ by: number; step: number } | null)[] = COLOURS.map(() => null);
	const keyframes: number[][][] = [];
	const record = () =>
		keyframes.push(bodies.map(b => [b.pos[0], b.pos[1], b.pos[2], b.q[0], b.q[1], b.q[2], b.q[3]].map(q4)));

	const finished = (b: Body) => b.thrown && (b.frozen || b.calmSteps >= settleSteps);

	const relVel = (c: Contact): Vec3 => {
		const vb = add(c.b.vel, cross(c.b.w, c.rb));
		return c.a ? sub(vb, add(c.a.vel, cross(c.a.w, c.ra))) : vb;
	};
	const effMass = (c: Contact, dir: Vec3) => {
		const rb = cross(c.rb, dir);
		let k = 1 + dot(rb, rb) * invI;
		if (c.a) {
			const ra = cross(c.ra, dir);
			k += 1 + dot(ra, ra) * invI;
		}
		return 1 / k;
	};
	const impulse = (c: Contact, p: Vec3) => {
		c.b.vel = add(c.b.vel, p);
		c.b.w = add(c.b.w, mul(cross(c.rb, p), invI));
		if (c.a) {
			c.a.vel = sub(c.a.vel, p);
			c.a.w = sub(c.a.w, mul(cross(c.ra, p), invI));
		}
	};

	const launches = throws.map((t, order) => ({
		body: bodies[COLOURS.indexOf(t.colour)],
		at: order * stepsPerThrow,
		t
	}));
	let launched = 0;
	let step = 0;
	record();
	while (step < maxSteps) {
		// Launch dice whose turn has come.
		if (launched < launches.length) {
			for (const { body, at, t } of launches) {
				if (!body.thrown && step >= at) {
					body.thrown = true;
					body.vel = [...t.velocity];
					if (t.kind) {
						// A strike goes for a die already resting in the arena, picked by the seed; with none yet it is a roll to the middle.
						const resting =
							t.kind === "strike" ? bodies.filter(o => o !== body && o.thrown && o.landed && !o.eliminated) : [];
						const target = resting.length ? resting[Math.floor((t.pick as number) * resting.length)] : null;
						if (target) {
							body.vel = aimedVelocity(
								body.pos,
								target.pos,
								t.lift as number,
								t.spread as number,
								cfg.throwStyle!.error.strike,
								cfg.gravity
							);
						}
						const kind = t.kind === "strike" && !target ? "drive" : t.kind;
						thrown.push({ colour: t.colour, kind, ...(target ? { target: COLOURS[bodies.indexOf(target)] } : {}) });
					}
					body.w = [...t.angularVelocity];
					launched++;
				}
			}
		}

		const live = bodies.filter(b => b.thrown && !b.eliminated);
		for (const b of bodies) {
			if (!b.thrown || b.frozen) continue;
			const still = b.landed && len(b.vel) < cfg.restSpeed && len(b.w) < cfg.restSpin;
			const decay = 1 - (still ? cfg.restDamping : cfg.linearDamping) * dt;
			const spinDecay = 1 - (still ? cfg.restDamping : cfg.angularDamping) * dt;
			b.vel = mul([b.vel[0], b.vel[1], b.vel[2] - cfg.gravity * dt], decay);
			b.w = mul(b.w, spinDecay);
		}
		for (const b of live) refresh(b, geo);

		// Contacts: floor first, then pairs in index order.
		const contacts: Contact[] = [];
		const addContact = (a: Body | null, b: Body, point: Vec3, n: Vec3, depth: number) => {
			const [t1, t2] = tangents(n);
			const c: Contact = {
				a,
				b,
				point,
				n,
				depth,
				ra: a ? sub(point, a.pos) : [0, 0, 0],
				rb: sub(point, b.pos),
				t1,
				t2,
				kn: 0,
				kt1: 0,
				kt2: 0,
				bounce: 0,
				accN: 0,
				accT1: 0,
				accT2: 0
			};
			c.kn = effMass(c, n);
			c.kt1 = effMass(c, t1);
			c.kt2 = effMass(c, t2);
			const vn = dot(relVel(c), n);
			c.bounce = vn < -cfg.restitutionThreshold ? -cfg.restitution * vn : 0;
			contacts.push(c);
		};
		for (const b of live) {
			for (const v of b.wv) {
				if (v[2] < 0 && v[0] * v[0] + v[1] * v[1] <= arenaSq) {
					b.landed = true;
					addContact(null, b, v, [0, 0, 1], -v[2]);
				}
			}
		}
		const reach = 2 * cfg.diceRadius;
		for (let i = 0; i < live.length; i++) {
			for (let j = i + 1; j < live.length; j++) {
				const d = sub(live[j].pos, live[i].pos);
				if (dot(d, d) >= reach * reach) continue;
				refreshAxes(live[i], geo);
				refreshAxes(live[j], geo);
				for (const hit of collideDice(live[i], live[j], geo)) {
					for (const p of hit.points) addContact(live[i], live[j], p, hit.n, hit.depth);
				}
			}
		}

		// Sequential impulses.
		for (let it = 0; it < cfg.solverIterations; it++) {
			for (const c of contacts) {
				const maxF = cfg.friction * c.accN;
				const l1 = -dot(relVel(c), c.t1) * c.kt1;
				const n1 = Math.max(-maxF, Math.min(maxF, c.accT1 + l1));
				impulse(c, mul(c.t1, n1 - c.accT1));
				c.accT1 = n1;
				const l2 = -dot(relVel(c), c.t2) * c.kt2;
				const n2 = Math.max(-maxF, Math.min(maxF, c.accT2 + l2));
				impulse(c, mul(c.t2, n2 - c.accT2));
				c.accT2 = n2;
				const lambda = (c.bounce - dot(relVel(c), c.n)) * c.kn;
				const next = Math.max(0, c.accN + lambda);
				impulse(c, mul(c.n, next - c.accN));
				c.accN = next;
			}
		}

		for (const c of contacts) {
			if (!c.a || c.accN <= HIT_IMPULSE) continue;
			const [ia, ib] = [bodies.indexOf(c.a), bodies.indexOf(c.b)];
			lastHit[ia] = { by: ib, step };
			lastHit[ib] = { by: ia, step };
		}

		// Push out residual penetration.
		for (const c of contacts) {
			const push = Math.min(Math.max(c.depth - cfg.slop, 0) * cfg.correction, cfg.diceRadius * 0.2);
			if (!push) continue;
			if (c.a) {
				c.a.pos = sub(c.a.pos, mul(c.n, push / 2));
				c.b.pos = add(c.b.pos, mul(c.n, push / 2));
			} else {
				c.b.pos = add(c.b.pos, mul(c.n, push));
			}
		}

		// Integrate, then elimination / freeze / calm bookkeeping.
		for (const b of bodies) {
			if (!b.thrown || b.frozen) continue;
			b.pos = add(b.pos, mul(b.vel, dt));
			b.q = qIntegrate(b.q, b.w, dt);
			if (b.eliminated) {
				if (b.pos[2] < -cfg.fallDepth) {
					b.frozen = true;
					b.vel = [0, 0, 0];
					b.w = [0, 0, 0];
				}
				continue;
			}
			const outside = b.pos[0] * b.pos[0] + b.pos[1] * b.pos[1] > arenaSq;
			if ((b.landed && outside) || b.pos[2] < -2 * cfg.diceRadius) {
				b.eliminated = true;
				const victim = bodies.indexOf(b);
				const hit = lastHit[victim];
				if (hit && (step - hit.step) * dt < KNOCKOUT_SECONDS) {
					knockouts.push({ by: COLOURS[hit.by], victim: COLOURS[victim], at: Math.round(step * dt * 100) / 100 });
				}
				continue;
			}
			const turned = 1 - Math.abs(b.q[0] * b.refQ[0] + b.q[1] * b.refQ[1] + b.q[2] * b.refQ[2] + b.q[3] * b.refQ[3]);
			const moved = len(sub(b.pos, b.refPos)) > cfg.settleDistance || turned > settleTurn;
			if (moved || !b.landed) {
				b.refPos = b.pos;
				b.refQ = b.q;
				b.calmSteps = 0;
			} else b.calmSteps++;
		}

		step++;
		if (step % cfg.keyframeEvery === 0) record();
		if (bodies.every(b => (b.eliminated ? b.frozen : finished(b)))) break;
	}
	if (step % cfg.keyframeEvery !== 0) record();

	return {
		keyframes,
		finals: bodies.map(b => ({
			position: b.pos.map(x => Math.round(x * 1e6) / 1e6) as Vec3,
			orientation: b.q,
			face: topFace(geo, b.q),
			eliminated: b.eliminated
		})),
		thrownAt: COLOURS.map((c, ci) => throwOf[ci] * stepsPerThrow * dt),
		duration: step * dt,
		timedOut: !bodies.every(b => (b.eliminated ? b.frozen : finished(b))),
		thrown,
		knockouts
	};
}
