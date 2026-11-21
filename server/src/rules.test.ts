// The game info screen states the odds from src/constants/rules.ts. This pins that text to what the Math SDK
// actually published, so changing a multiplier or the RTP target and regenerating cannot leave the screen lying.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";

import { config } from "./config.ts";
import { loadOdds, type Tier } from "./odds.ts";
import { COLOURS } from "./sim/config.ts";
import {
	BULLSEYE_RADIUS_CM,
	COST_MULTIPLIER,
	MAX_WIN_MULTIPLIER,
	REFUND_MULTIPLIER,
	RTP_PERCENT,
	WIN_PAYOUTS
} from "../../src/constants/rules.ts";

const dir = config.dataDir;
const index = JSON.parse(readFileSync(join(dir, "index.json"), "utf8")) as { modes: { name: string; cost: number }[] };
const tiers = Object.keys(WIN_PAYOUTS) as Tier[];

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
	test("each tier's payout, the bullseye and the refund are the published odds", () => {
		const odds = loadOdds(dir);
		assert.equal(REFUND_MULTIPLIER, odds.refund);
		assert.equal(BULLSEYE_RADIUS_CM, odds.bullseyeRadius);
		for (const tier of tiers) assert.equal(WIN_PAYOUTS[tier], odds.win[tier]["1"], tier);
	});

	test("tied winners split their die's payout equally, to the cent", () => {
		const odds = loadOdds(dir);
		for (const tier of tiers) {
			for (const tied of [1, 2, 3, 4]) {
				const split = Math.round((WIN_PAYOUTS[tier] / tied) * 100) / 100;
				assert.equal(odds.win[tier][String(tied)], split, `${tier} x${tied}`);
			}
		}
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

	test("every colour wins exactly one round in four, so all four really do have identical odds", () => {
		for (const colour of COLOURS) {
			const rows = lookup(colour);
			const total = rows.reduce((sum, [weight]) => sum + weight, 0);
			const wins = rows.filter(([, payout]) => payout > 0).reduce((sum, [weight]) => sum + weight, 0);
			const chance = wins / total;
			assert.ok(Math.abs(chance - 1 / COLOURS.length) < 0.0005, `${colour} wins ${(100 * chance).toFixed(3)}%`);
		}
	});
});
