// The payout table the Math SDK publishes next to the books (math/games/dice_magic/run.py -> server/data/odds.json).
// The odds are the multipliers in game_config.py and nowhere else (ARCHITECTURE §42): the multiplayer server pays from
// this file, exactly as the single-player books do, and never carries a multiplier of its own. A winning die pays by
// what it earned: a plain win, a 20, a place inside the bullseye, or both (the max win).

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { config } from "./config.ts";
import type { Colour } from "./sim/config.ts";

export type Tier = "base" | "twenty" | "bullseye" | "max";

export interface Odds {
	/** Paid when every die is eliminated: the stake back. */
	refund: number;
	/** A die this close to the centre (cm, inclusive) is in the bullseye. */
	bullseyeRadius: number;
	/** What a winning die pays for its tier, as a multiple of the stake, by how many colours tied for the win ("1" = alone). */
	win: Record<Tier, Record<string, number>>;
}

/** The part of a scored round a payout depends on. */
export interface Scored {
	winners: readonly Colour[];
	dice: readonly { colour: Colour; face: number; distance: number }[];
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

/** What a winning die earned: a 20, a place in the bullseye (inclusive, as the SDK counts it), both, or neither. */
export function tierOf(odds: Odds, die: { face: number; distance: number }): Tier {
	const twenty = die.face === 20;
	const bullseye = die.distance <= odds.bullseyeRadius;
	return twenty && bullseye ? "max" : bullseye ? "bullseye" : twenty ? "twenty" : "base";
}

/** What a bet on `colour` pays, as a multiple of the stake, when the round ended as `round` says. */
export function payoutMultiplier(odds: Odds, colour: Colour, round: Scored): number {
	if (round.winners.length === 0) return odds.refund;
	if (!round.winners.includes(colour)) return 0;
	const die = round.dice.find(d => d.colour === colour);
	if (!die) throw new Error(`No ${colour} die in the round`);
	return odds.win[tierOf(odds, die)][String(round.winners.length)];
}
