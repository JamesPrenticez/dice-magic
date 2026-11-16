// Writes tiny Math SDK publish files (index.json, lookup tables, zstd books) so tests don't need the real 75 MB set.
// Not a *.test.ts file, so `node --test` doesn't run it.

import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { zstdCompressSync } from "node:zlib";

import { config } from "./config.ts";
import { clearOdds, type Odds } from "./odds.ts";
import { COLOURS } from "./sim/config.ts";

/** One book's round: the colours that won it. */
export interface FixtureRound {
	winners: string[];
}

/** The fixture's own odds - a lone winner pays 3.8x, a tie splits it, nobody left refunds - not the game's. */
export const fixturePays = (colour: string, winners: string[]) =>
	winners.length === 0 ? 100 : winners.includes(colour) ? Math.round(380 / winners.length) : 0;

export function writeBooks(dir: string, rounds: FixtureRound[], weights: number[] = rounds.map(() => 1)): void {
	mkdirSync(dir, { recursive: true });
	const modes = COLOURS.map(colour => {
		const books = rounds.map((r, id) => ({
			id,
			payoutMultiplier: fixturePays(colour, r.winners),
			events: [{ index: 0, type: "diceRound", winners: r.winners }]
		}));
		writeFileSync(
			join(dir, `books_${colour}.jsonl.zst`),
			zstdCompressSync(books.map(b => JSON.stringify(b)).join("\n"))
		);
		writeFileSync(
			join(dir, `lookUpTable_${colour}_0.csv`),
			books.map((b, i) => `${b.id},${weights[i]},${b.payoutMultiplier}`).join("\n") + "\n"
		);
		return { name: colour, cost: 1, events: `books_${colour}.jsonl.zst`, weights: `lookUpTable_${colour}_0.csv` };
	});
	writeFileSync(join(dir, "index.json"), JSON.stringify({ modes }));
}

/** The payout table the SDK publishes as odds.json, with the fixture's own numbers (3.8x alone, split on a tie, 1x refund). */
export const FIXTURE_ODDS: Odds = { refund: 1, win: { "1": 3.8, "2": 1.9, "3": 1.27, "4": 0.95 } };

/** Points the server at a temp data dir holding only FIXTURE_ODDS, for tests that go through the singleton round loop. */
export function useFixtureOdds(): void {
	const dir = mkdtempSync(join(tmpdir(), "odds-"));
	writeFileSync(join(dir, "odds.json"), JSON.stringify(FIXTURE_ODDS));
	config.dataDir = dir;
	clearOdds();
}
