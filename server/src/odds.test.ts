import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { config } from "./config.ts";
import { clearOdds, loadOdds, payoutMultiplier } from "./odds.ts";
import { FIXTURE_ODDS } from "./test-books.ts";

test("a lone winner takes the full multiple, tied winners the split one, nobody left refunds, losers get nothing", () => {
	assert.equal(payoutMultiplier(FIXTURE_ODDS, "red", ["red"]), 3.8);
	assert.equal(payoutMultiplier(FIXTURE_ODDS, "green", ["red", "green"]), 1.9);
	assert.equal(payoutMultiplier(FIXTURE_ODDS, "blue", []), 1);
	assert.equal(payoutMultiplier(FIXTURE_ODDS, "blue", ["red"]), 0);
});

test("loadOdds reads odds.json from the data dir, and names the fix when it is missing", () => {
	const dir = mkdtempSync(join(tmpdir(), "odds-"));
	assert.throws(() => loadOdds(dir), /pnpm math:books/);
	writeFileSync(join(dir, "odds.json"), JSON.stringify(FIXTURE_ODDS));
	assert.deepEqual(loadOdds(dir), FIXTURE_ODDS);
	clearOdds();
});

// The fixture stands in for the SDK's published table; if the real one has been built, they must agree.
test(
	"the fixture odds match the odds the SDK published",
	{ skip: !existsSync(join(config.dataDir, "odds.json")) },
	() => {
		assert.deepEqual(JSON.parse(readFileSync(join(config.dataDir, "odds.json"), "utf8")), FIXTURE_ODDS);
	}
);
