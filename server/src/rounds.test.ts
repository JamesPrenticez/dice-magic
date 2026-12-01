// Run: pnpm test:server  (node --test, no framework)
//
// Pure unit tests for dice scoring and the deterministic round roll. No HTTP, no state.

import assert from "node:assert/strict";
import { test } from "node:test";

import { rollDiceRound, scoreDice } from "./rounds.ts";
import { type Colour, COLOURS, PHYSICS_V1, PHYSICS_V2 } from "./sim/config.ts";
import { simulate } from "./sim/simulate.ts";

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

test("a V2 round carries how each die was thrown and who was knocked out; a V1 round does not", () => {
	const v1 = rollDiceRound("dice", "client", 1).playback;
	assert.equal("throws" in v1, false);
	assert.equal("knockouts" in v1, false);

	let sawKnockout = false;
	for (let nonce = 0; nonce < 30; nonce++) {
		const a = rollDiceRound("dice", "client", nonce, PHYSICS_V2);
		assert.deepEqual(a, rollDiceRound("dice", "client", nonce, PHYSICS_V2));
		assert.equal(a.outcome.version, PHYSICS_V2.version);
		assert.deepEqual(
			a.playback.throws?.map(t => t.colour),
			a.outcome.order
		);
		for (const k of a.playback.knockouts ?? []) {
			sawKnockout = true;
			assert.equal(a.outcome.dice.find(d => d.colour === k.victim)?.eliminated, true);
		}
	}
	assert.ok(sawKnockout, "30 V2 rounds should include a knock-out");
});
