// Run: pnpm test:server  (node --test, no framework)
//
// Pure unit tests for dice scoring and the deterministic round roll. No HTTP, no state.

import assert from "node:assert/strict";
import { test } from "node:test";

import { WIN_MULTIPLIER } from "./constants.ts";
import { rollDiceRound, scoreDice } from "./rounds.ts";
import { type Colour, COLOURS, PHYSICS_V1 } from "./sim/config.ts";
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

// --- House edge ---

/** The game's target return to player. The Math SDK tunes every colour to it (math/games/dice_magic/run.py). */
const TARGET_RTP = 0.95;

test("the win multiplier gives the target RTP, because the four colours win equally often", () => {
	// A flat bet on any colour wins a quarter of the time (a one-off 100k-round batch measured 24.8–25.1% per colour, colour
	// χ² 1.58, RTP 95.00%), so the return is the multiplier over four. Later throwers win very slightly more often
	// (24.5% first → 25.4% last), which doesn't touch this: the throwing order is a uniform shuffle of the colours.
	// If the physics changes, regenerate the books (`pnpm math:rounds`, `pnpm math:books`) and compare the colours' win rates.
	assert.ok(
		Math.abs(Number(WIN_MULTIPLIER) / COLOURS.length - TARGET_RTP) < 0.005,
		`RTP ${Number(WIN_MULTIPLIER) / 4}`
	);
});
