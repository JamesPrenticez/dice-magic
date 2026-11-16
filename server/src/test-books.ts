// Writes tiny Math SDK publish files (index.json, lookup tables, zstd books) so tests don't need the real 75 MB set.
// Not a *.test.ts file, so `node --test` doesn't run it.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { zstdCompressSync } from "node:zlib";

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
