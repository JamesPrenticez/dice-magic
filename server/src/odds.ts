// The payout table the Math SDK publishes next to the books (math/games/dice_magic/run.py -> server/data/odds.json).
// The odds are `WIN_MULTIPLIER` in game_config.py and nowhere else (ARCHITECTURE §42): the multiplayer server pays from
// this file, exactly as the single-player books do, and never carries a multiplier of its own.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { config } from "./config.ts";
import type { Colour } from "./sim/config.ts";

export interface Odds {
	/** Paid when every die is eliminated: the stake back. */
	refund: number;
	/** What a winning colour pays, as a multiple of the stake, by how many colours tied for the win ("1" = alone). */
	win: Record<string, number>;
}

let loaded: Odds | undefined;

/** Reads (once) the published odds; fails with the fix when the SDK output has not been built. */
export function loadOdds(dir = config.dataDir): Odds {
	if (loaded) return loaded;
	try {
		return (loaded = JSON.parse(readFileSync(join(dir, "odds.json"), "utf8")) as Odds);
	} catch (err) {
		throw new Error(`No odds in ${dir}/odds.json - run \`pnpm math:books\` first`, { cause: err });
	}
}

/** Forgets the loaded odds, so the next load reads the file again (tests point `dir` somewhere new). */
export function clearOdds(): void {
	loaded = undefined;
}

/** What a bet on `colour` pays, as a multiple of the stake, when `winners` won the round. */
export function payoutMultiplier(odds: Odds, colour: Colour, winners: readonly Colour[]): number {
	if (winners.length === 0) return odds.refund;
	if (!winners.includes(colour)) return 0;
	return odds.win[String(winners.length)];
}
