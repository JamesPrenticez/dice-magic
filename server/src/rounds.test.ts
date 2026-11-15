// Run: pnpm test:server  (node --test, no framework)
//
// Pure unit tests for round generation. No HTTP, no state — rollRound is
// deterministic in its seed triple. Retune OUTCOMES in constants.ts and these
// are the checks that must still hold: the roll is reproducible, only table
// multipliers come out, every one is reachable, and the RTP lands on target.

import assert from "node:assert/strict";
import { test } from "node:test";

import { MULTIPLIERS, RTP } from "./constants.ts";
import { rollRound } from "./rounds.ts";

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
