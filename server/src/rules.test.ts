// The game info screen states the odds from src/constants/rules.ts. This pins that text to what the Math SDK
// actually published, so changing WIN_MULTIPLIER or the RTP target and regenerating cannot leave the screen lying.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";

import { config } from "./config.ts";
import { loadOdds } from "./odds.ts";
import { COLOURS } from "./sim/config.ts";
import {
	COST_MULTIPLIER,
	MAX_WIN_MULTIPLIER,
	REFUND_MULTIPLIER,
	RTP_PERCENT,
	WIN_PAYOUTS
} from "../../src/constants/rules.ts";

const dir = config.dataDir;
const index = JSON.parse(readFileSync(join(dir, "index.json"), "utf8")) as { modes: { name: string; cost: number }[] };

/** [weight, payoutMultiplier x100] per book, from a colour's published lookup table. */
const lookup = (colour: string): [number, number][] =>
	readFileSync(join(dir, `lookUpTable_${colour}_0.csv`), "utf8")
		.split("\n")
		.filter(line => line.trim())
		.map(line => {
			const [, weight, payout] = line.split(",").map(Number);
			return [weight, payout];
		});

describe("the game info numbers match the published math", () => {
	test("payouts and refund are the published odds", () => {
		const odds = loadOdds(dir);
		assert.equal(REFUND_MULTIPLIER, odds.refund);
		// The screen shows two decimals, so 3.8 / 3 is stated as 1.27.
		const published = Object.fromEntries(
			Object.entries(odds.win).map(([n, pays]) => [n, Math.round(pays * 100) / 100])
		);
		assert.deepEqual({ ...WIN_PAYOUTS }, published);
	});

	test("every colour is a bet mode that costs the stake once", () => {
		assert.deepEqual(index.modes.map(m => m.name).sort(), [...COLOURS].sort());
		for (const mode of index.modes) assert.equal(mode.cost, COST_MULTIPLIER, mode.name);
	});

	test("every colour's RTP is the stated one, and no book pays more than the stated max win", () => {
		for (const colour of COLOURS) {
			const rows = lookup(colour);
			const total = rows.reduce((sum, [weight]) => sum + weight, 0);
			const rtp = rows.reduce((sum, [weight, payout]) => sum + (weight * payout) / 100, 0) / total;
			assert.ok(Math.abs(rtp * 100 - RTP_PERCENT) < 0.01, `${colour} RTP is ${(rtp * 100).toFixed(4)}%`);
			assert.equal(Math.max(...rows.map(([, payout]) => payout)) / 100, MAX_WIN_MULTIPLIER, colour);
		}
	});
});
