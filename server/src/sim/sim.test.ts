// Run: pnpm test:server  (node --test, no framework)
//
// Physics prototype checks (BUILD-PLAN Phase 1): geometry, determinism, termination, floor/dice non-penetration,
// elimination. Whole-round stability over thousands of rounds is the gate script, not this file.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import { COLOURS, PHYSICS_V1, PHYSICS_V2 } from "./config.ts";
import { buildD20, topFace } from "./d20.ts";
import { cross, dot, qrot, type Quat, type Vec3 } from "./math.ts";
import { simulate } from "./simulate.ts";
import { aimedVelocity, type Throw } from "./throws.ts";
import { runWorld } from "./world.ts";

const geo = buildD20(PHYSICS_V1.diceRadius);
const INRADIUS = dot(geo.vertices[geo.faces[0].verts[0]], geo.faces[0].normal);

/** Quaternion rotating unit `a` onto unit `b`. */
function rotateTo(a: Vec3, b: Vec3): Quat {
	const c = cross(a, b);
	const w = 1 + dot(a, b);
	if (w < 1e-9) return [0, 1, 0, 0];
	const n = Math.sqrt(w * w + dot(c, c));
	return [w / n, c[0] / n, c[1] / n, c[2] / n];
}

/** Generic unit quaternion: identity would drop the die edge-first and leave it balanced there. */
const TILT: Quat = [0.9, 0.3, 0.2, 0.1].map((x, _, a) => x / Math.hypot(...a)) as Quat;

/** A throw dropped from `position` with no velocity; override per colour to script a scenario. */
function drop(colour: Throw["colour"], position: Vec3, extra: Partial<Throw> = {}): Throw {
	return {
		colour,
		position,
		velocity: [0, 0, 0],
		angularVelocity: [0, 0, 0],
		orientation: TILT,
		...extra
	};
}

/** Four dice resting far apart, with `overrides` replacing individual colours. Thrown in COLOURS order. */
function scenario(overrides: Partial<Record<Throw["colour"], Throw>> = {}): Throw[] {
	const spots: Vec3[] = [
		[-8, -8, 4],
		[8, -8, 4],
		[8, 8, 4],
		[-8, 8, 4]
	];
	return COLOURS.map((c, i) => overrides[c] ?? drop(c, spots[i]));
}

test("D20 geometry: 20 faces, 12 vertices, numbers 1–20, opposite faces sum to 21", () => {
	assert.equal(geo.vertices.length, 12);
	assert.equal(geo.faces.length, 20);
	assert.deepEqual(
		geo.faces.map(f => f.number).sort((a, b) => a - b),
		Array.from({ length: 20 }, (_, i) => i + 1)
	);
	geo.faces.forEach((f, i) => assert.equal(f.number + geo.faces[geo.opposite[i]].number, 21));
	assert.equal(geo.faceAxes.length, 10);
	assert.equal(geo.edgeAxes.length, 15);
	assert.ok(geo.inertia > 0 && geo.inertia < PHYSICS_V1.diceRadius ** 2);
});

test("face numbering is pinned, because the client's die must match it", () => {
	// Pinned identically in src/components/dice-scene/dieGeometry.test.ts — change one and the other test fails.
	assert.deepEqual(
		geo.faces.map(f => f.number),
		[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 17, 18, 14, 16, 19, 13, 11, 15, 20]
	);
	assert.deepEqual(
		geo.faces.map(f => f.verts),
		[
			[0, 2, 1],
			[0, 1, 7],
			[0, 6, 2],
			[0, 5, 6],
			[0, 7, 5],
			[1, 2, 8],
			[1, 3, 7],
			[1, 8, 3],
			[2, 6, 4],
			[2, 4, 8],
			[3, 11, 7],
			[3, 8, 9],
			[3, 9, 11],
			[4, 6, 10],
			[4, 9, 8],
			[4, 10, 9],
			[5, 10, 6],
			[5, 7, 11],
			[5, 11, 10],
			[9, 10, 11]
		]
	);
});

test("topFace reports the face whose normal points up, for every face", () => {
	for (const f of geo.faces) assert.equal(topFace(geo, rotateTo(f.normal, [0, 0, 1])), f.number);
});

test("simulate is deterministic and nonce-sensitive", () => {
	const a = simulate("seed", "client", 3);
	assert.deepEqual(simulate("seed", "client", 3), a);
	assert.notDeepEqual(simulate("seed", "client", 4).final, a.final);
	assert.deepEqual([...a.order].sort(), [...COLOURS].sort());
	assert.equal(a.version, PHYSICS_V1.version);
});

test("a die dropped on the floor rests flat on a face and settles", () => {
	const r = runWorld(scenario());
	assert.equal(r.timedOut, false);
	r.finals.forEach((f, i) => {
		assert.equal(f.eliminated, false);
		assert.ok(Math.abs(f.position[2] - INRADIUS) < 0.05, `die ${i} rests at z=${f.position[2]}`);
		const up = geo.faces.find(g => g.number === f.face)!;
		assert.ok(qrot(f.orientation, up.normal)[2] > 0.99, "the reported face is the one pointing up");
	});
});

test("a die dropped onto a resting die lands on top of it, not through it", () => {
	const r = runWorld(
		scenario({ red: drop("red", [0, 0, 4]), green: drop("green", [0.2, 0.1, 4.5]) }) // red lands first, green second
	);
	const [red, green] = r.finals;
	assert.equal(r.timedOut, false);
	const gap = Math.hypot(
		red.position[0] - green.position[0],
		red.position[1] - green.position[1],
		red.position[2] - green.position[2]
	);
	assert.ok(gap > 1.6, `centres only ${gap.toFixed(3)} cm apart`);
	assert.ok(red.position[2] > 0.9, "red stayed above the floor");
	assert.ok(green.position[2] > 0.9, "green stayed above the floor");
});

test("a die that never reaches the floor, or rolls off the edge, is eliminated and stays gone", () => {
	const r = runWorld(
		scenario({
			blue: drop("blue", [30, 0, 4]),
			red: drop("red", [14, 0, 3], { velocity: [90, 0, 0] })
		})
	);
	assert.equal(r.timedOut, false);
	for (const i of [0, 2]) {
		assert.equal(r.finals[i].eliminated, true);
		assert.ok(r.finals[i].position[2] < -PHYSICS_V1.fallDepth);
	}
	assert.equal(r.finals[1].eliminated, false);
	assert.equal(r.finals[3].eliminated, false);
	// Once a die is eliminated it never climbs back to the floor.
	const lastZ = r.keyframes.map(f => f[2][2]);
	assert.ok(lastZ.at(-1)! < lastZ[Math.ceil(lastZ.length / 2)]);
});

test("rounds terminate, stay finite and keep survivors on the floor across many seeds", () => {
	for (let i = 0; i < 60; i++) {
		const r = simulate("stability", "client", i);
		assert.equal(r.timedOut, false, `round ${i} timed out`);
		assert.ok(r.duration < PHYSICS_V1.maxSeconds);
		for (const frame of r.keyframes) for (const d of frame) assert.ok(d.every(Number.isFinite), `round ${i} has NaN`);
		for (const f of r.final) {
			if (f.eliminated) assert.ok(f.position[2] < -PHYSICS_V1.fallDepth);
			else {
				assert.ok(f.distance <= PHYSICS_V1.arenaRadius, `round ${i}: survivor at ${f.distance} cm`);
				assert.ok(f.position[2] > INRADIUS - 0.1, `round ${i}: survivor sank to z=${f.position[2]}`);
				assert.ok(f.face >= 1 && f.face <= 20);
			}
		}
	}
});

// --- PHYSICS_V1 is published: every round ever dealt replays with it, so it must never change. ---

test("PHYSICS_V1 still produces exactly the rounds it always has (pinned hash)", () => {
	const h = createHash("sha256");
	for (let n = 0; n < 40; n++) {
		const r = simulate("v1-pin", "client", n);
		h.update(JSON.stringify([r.order, r.final, r.keyframes, r.thrownAt, r.duration, r.throws]));
	}
	assert.equal(h.digest("hex"), "38430b318e41afe170b8028cd49e529c4738b2874b4662e93ec32fcc345021b0");
});

// --- PHYSICS_V2: aimed throws, knock-outs. ---

const V2_ROUNDS = 80;
let v2Cache: ReturnType<typeof simulate>[] | undefined;
const v2 = () => (v2Cache ??= Array.from({ length: V2_ROUNDS }, (_, n) => simulate("v2", "client", n, PHYSICS_V2)));

test("aimedVelocity lands a thrown die on its target", () => {
	const from: Vec3 = [22, 0, 5];
	const lift = 60;
	const v = aimedVelocity(from, [0, 0], lift, 0, 0.08, PHYSICS_V2.gravity);
	const flight = (lift + Math.sqrt(lift * lift + 2 * PHYSICS_V2.gravity * from[2])) / PHYSICS_V2.gravity;
	assert.ok(Math.abs(from[0] + v[0] * flight) < 1e-9, "arrives over the target");
	assert.ok(Math.abs(from[2] + lift * flight - (PHYSICS_V2.gravity * flight ** 2) / 2) < 1e-9, "arrives at the floor");
	assert.equal(v[1], 0);
	// A positive spread overshoots by up to the error, a negative one falls short.
	assert.ok(aimedVelocity(from, [0, 0], lift, 1, 0.08, PHYSICS_V2.gravity)[0] < v[0]);
	assert.ok(aimedVelocity(from, [0, 0], lift, -1, 0.08, PHYSICS_V2.gravity)[0] > v[0]);
});

test("PHYSICS_V2 is deterministic, versioned, and throws every die with a kind", () => {
	const a = v2()[0];
	assert.deepEqual(simulate("v2", "client", 0, PHYSICS_V2), a);
	assert.equal(a.version, "physics-v2");
	assert.deepEqual(a.throws.map(t => t.colour).sort(), [...COLOURS].sort());
	assert.ok(a.throws.every(t => t.kind && t.aim && t.lift && t.pick !== undefined));
	assert.equal(a.thrown.length, 4);
	assert.deepEqual(
		a.thrown.map(t => t.colour),
		a.order
	);
});

test("the seed mixes the throw types about a quarter lobs, a quarter rolls to the middle, the rest strikes", () => {
	const drawn = v2().flatMap(r => r.throws.map(t => t.kind));
	const share = (kind: string) => drawn.filter(k => k === kind).length / drawn.length;
	assert.ok(Math.abs(share("lob") - 0.25) < 0.1, `lobs ${share("lob")}`);
	assert.ok(Math.abs(share("drive") - 0.25) < 0.1, `rolls ${share("drive")}`);
	assert.ok(Math.abs(share("strike") - 0.5) < 0.1, `strikes ${share("strike")}`);
});

test("a strike aims at another die on the board; the first die thrown has nothing to hit and rolls to the middle", () => {
	for (const r of v2()) {
		assert.notEqual(r.thrown[0].kind, "strike");
		assert.equal(r.thrown[0].target, undefined);
		r.thrown.forEach((t, i) => {
			if (t.kind !== "strike") return assert.equal(t.target, undefined);
			assert.ok(t.target && t.target !== t.colour);
			assert.ok(
				r.thrown.slice(0, i).some(earlier => earlier.colour === t.target),
				"the target was already thrown"
			);
		});
	}
});

test("a knock-out is a real contact: another die hit the victim, who is out and was thrown before the end", () => {
	const all = v2().flatMap(r => r.knockouts.map(k => ({ r, k })));
	assert.ok(all.length >= 3, `only ${all.length} knock-outs in ${V2_ROUNDS} rounds`);
	for (const { r, k } of all) {
		assert.notEqual(k.by, k.victim);
		assert.equal(r.final[COLOURS.indexOf(k.victim)].eliminated, true);
		assert.ok(k.at > 0 && k.at <= r.duration);
	}
	const withOne = v2().filter(r => r.knockouts.length).length;
	assert.ok(withOne / V2_ROUNDS < 0.5, "knock-outs stay an event, not every round");
	for (const r of v2()) {
		const victims = r.knockouts.map(k => k.victim);
		assert.equal(new Set(victims).size, victims.length, "a die is knocked out once");
	}
});

test("PHYSICS_V2 rounds terminate with finite keyframes and survivors inside the arena", () => {
	for (const r of v2()) {
		assert.equal(r.timedOut, false);
		for (const frame of r.keyframes) for (const d of frame) assert.ok(d.every(Number.isFinite));
		for (const f of r.final) if (!f.eliminated) assert.ok(f.distance <= PHYSICS_V2.arenaRadius);
	}
});

test("PHYSICS_V1 rounds record no throw kinds", () => {
	const r = simulate("seed", "client", 3);
	assert.deepEqual(r.thrown, []);
});
