// Run: pnpm test:server  (node --test, no framework)
//
// Pure unit tests for round generation. No HTTP, no state — rollRound is
// deterministic in its seed triple. Retune OUTCOMES in constants.ts and these
// are the checks that must still hold: the roll is reproducible, only table
// multipliers come out, every one is reachable, and the RTP lands on target.

import assert from "node:assert/strict";
import { test } from "node:test";

import { MULTIPLIERS, RTP } from "./constants.ts";
import { rollDiceRound, rollRound, scoreDice } from "./rounds.ts";
import { type Colour, COLOURS, PHYSICS_V1 } from "./sim/config.ts";
import { simulate } from "./sim/simulate.ts";

/** The game's target return to player — change with the table. */
const TARGET_RTP = 0.96;

test("rollRound is deterministic in (serverSeed, clientSeed, nonce)", () => {
	for (const nonce of [0, 1, 7, 42, 999]) {
		assert.deepEqual(rollRound("s", "c", nonce), rollRound("s", "c", nonce));
	}
	// Different seeds ⇒ independent streams; five colliding rounds across two seeds is vanishingly unlikely.
	const a = [0, 1, 2, 3, 4].map(n => JSON.stringify(rollRound("alpha", "x", n)));
	const b = [0, 1, 2, 3, 4].map(n => JSON.stringify(rollRound("beta", "x", n)));
	assert.notDeepEqual(a, b);
});

test("the weighted roll reaches every multiplier, and only those", () => {
	const seen = new Set<string>();
	for (let nonce = 0; nonce < 20_000; nonce++) seen.add(rollRound("coverage", "check", nonce).outcome.multiplier);
	assert.deepEqual([...seen].sort(), [...MULTIPLIERS].sort());
});

test("the table's RTP is the target, and a long simulated run converges on it", () => {
	assert.ok(Math.abs(RTP - TARGET_RTP) < 1e-9, `table RTP ${RTP}`);
	const rounds = 200_000;
	let paid = 0;
	for (let nonce = 0; nonce < rounds; nonce++) paid += Number(rollRound("rtp", "check", nonce).outcome.multiplier);
	assert.ok(Math.abs(paid / rounds - TARGET_RTP) < 0.03, `simulated RTP ${paid / rounds}`);
});

// --- Dice Magic scoring (BUILD-PLAN Phase 2) ---

const die = (colour: Colour, face: number, distance: number, eliminated = false) => ({
	colour,
	face,
	distance,
	eliminated,
	position: [0, 0, 0] as [number, number, number],
	orientation: [1, 0, 0, 0] as [number, number, number, number]
});

test("score is face − distance, and the highest surviving score wins (spec §4 example)", () => {
	const { dice, winners } = scoreDice([
		die("red", 18, 4),
		die("green", 20, 8),
		die("blue", 15, 2),
		die("purple", 12, 1)
	]);
	assert.deepEqual(
		dice.map(d => d.score),
		[14, 12, 13, 11]
	);
	assert.deepEqual(winners, ["red"]);
});

test("exactly equal top scores are joint winners, in colour order", () => {
	const { winners } = scoreDice([die("red", 15, 3), die("green", 10, 1), die("blue", 17, 5), die("purple", 5, 4)]);
	assert.deepEqual(winners, ["red", "blue"]); // 12 and 12
});

test("scores are quantised to 1e-6 cm so float noise cannot split or fake a tie", () => {
	// 0.1 + 0.2 ≠ 0.3 in float64; both distances must still tie.
	const { dice, winners } = scoreDice([
		die("red", 10, 0.1 + 0.2),
		die("green", 10, 0.3),
		die("blue", 1, 0),
		die("purple", 1, 0)
	]);
	assert.equal(dice[0].score, dice[1].score);
	assert.deepEqual(winners, ["red", "green"]);
});

test("an eliminated die has no score and cannot win, whatever its face", () => {
	const { dice, winners } = scoreDice([
		die("red", 20, 0, true),
		die("green", 3, 9),
		die("blue", 2, 9),
		die("purple", 1, 9, true)
	]);
	assert.equal(dice[0].score, null);
	assert.equal(dice[3].score, null);
	assert.deepEqual(winners, ["green"]);
});

test("with every die eliminated there are no winners", () => {
	const { winners } = scoreDice(COLOURS.map(c => die(c, 20, 0, true)));
	assert.deepEqual(winners, []);
});

test("rollDiceRound is deterministic, and its outcome agrees with the simulation it came from", () => {
	for (let nonce = 0; nonce < 20; nonce++) {
		const a = rollDiceRound("dice", "client", nonce);
		assert.deepEqual(a, rollDiceRound("dice", "client", nonce));
		const sim = simulate("dice", "client", nonce);
		assert.deepEqual(a.outcome.order, sim.order);
		assert.deepEqual(a.outcome.throws, sim.throws);
		assert.deepEqual(
			a.outcome.dice.map(d => [d.colour, d.face, d.distance, d.eliminated]),
			sim.final.map(f => [f.colour, f.face, f.distance, f.eliminated])
		);
		assert.deepEqual(a.playback.keyframes, sim.keyframes);
		assert.equal(a.outcome.version, PHYSICS_V1.version);
	}
});

test("winners are exactly the surviving dice holding the maximum score", () => {
	for (let nonce = 0; nonce < 60; nonce++) {
		const { dice, winners } = rollDiceRound("winners", "client", nonce).outcome;
		const alive = dice.filter(d => !d.eliminated);
		if (!alive.length) {
			assert.deepEqual(winners, []);
			continue;
		}
		const top = Math.max(...alive.map(d => d.score as number));
		assert.deepEqual(
			winners,
			alive.filter(d => d.score === top).map(d => d.colour)
		);
		assert.ok(winners.length >= 1);
	}
});
