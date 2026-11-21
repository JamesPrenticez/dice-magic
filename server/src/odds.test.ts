import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { config } from "./config.ts";
import { clearOdds, loadOdds, payoutMultiplier, type Scored, tierOf } from "./odds.ts";
import type { Colour } from "./sim/config.ts";
import { FIXTURE_ODDS } from "./test-books.ts";

/** A round the given colours won, where every die rests on a 10, 5 cm out, unless `earned` says what the winners got. */
const round = (winners: Colour[], earned: { face?: number; distance?: number } = {}): Scored => ({
	winners,
	dice: (["red", "green", "blue", "purple"] as const).map(colour => ({
		colour,
		face: winners.includes(colour) ? (earned.face ?? 10) : 10,
		distance: winners.includes(colour) ? (earned.distance ?? 5) : 5
	}))
});

test("a lone winner takes the full multiple, tied winners the split one, nobody left refunds, losers get nothing", () => {
	assert.equal(payoutMultiplier(FIXTURE_ODDS, "red", round(["red"])), 3.8);
	assert.equal(payoutMultiplier(FIXTURE_ODDS, "green", round(["red", "green"])), 1.9);
	assert.equal(payoutMultiplier(FIXTURE_ODDS, "blue", round([])), 1);
	assert.equal(payoutMultiplier(FIXTURE_ODDS, "blue", round(["red"])), 0);
});

test("a winning die pays by its tier: plain, a 20, the bullseye, or both", () => {
	const pays = (earned: { face?: number; distance?: number }) =>
		payoutMultiplier(FIXTURE_ODDS, "red", round(["red"], earned));
	assert.equal(pays({}), 3.8);
	assert.equal(pays({ face: 20 }), 6);
	assert.equal(pays({ distance: 1.5 }), 8);
	assert.equal(pays({ face: 20, distance: 1.5 }), 40);
	assert.equal(pays({ face: 19, distance: 1.5 }), 8);
});

test("the bullseye includes its edge and nothing beyond it", () => {
	assert.equal(tierOf(FIXTURE_ODDS, { face: 10, distance: 2 }), "bullseye");
	assert.equal(tierOf(FIXTURE_ODDS, { face: 10, distance: 2.000001 }), "base");
	assert.equal(tierOf(FIXTURE_ODDS, { face: 20, distance: 0 }), "max");
	assert.equal(tierOf(FIXTURE_ODDS, { face: 20, distance: 9 }), "twenty");
});

test("loadOdds reads odds.json from the data dir, and names the fix when it is missing", () => {
	const dir = mkdtempSync(join(tmpdir(), "odds-"));
	assert.throws(() => loadOdds(dir), /pnpm math:books/);
	writeFileSync(join(dir, "odds.json"), JSON.stringify(FIXTURE_ODDS));
	assert.deepEqual(loadOdds(dir), FIXTURE_ODDS);
	clearOdds();
});

// The fixture's numbers are its own, but the shape must be the SDK's: same tiers, same tie counts, same fields.
test(
	"the fixture odds have the shape the SDK published",
	{ skip: !existsSync(join(config.dataDir, "odds.json")) },
	() => {
		const published = JSON.parse(readFileSync(join(config.dataDir, "odds.json"), "utf8"));
		const shape = (odds: typeof FIXTURE_ODDS) => ({
			fields: Object.keys(odds).sort(),
			tiers: Object.keys(odds.win).sort(),
			ties: Object.values(odds.win).map(byTied => Object.keys(byTied).sort())
		});
		assert.deepEqual(shape(FIXTURE_ODDS), shape(published));
	}
);
