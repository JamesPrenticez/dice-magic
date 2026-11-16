// Turns a shared-round snapshot into the `Round` the scene replays (the same shape single player deals). Pure.

import type { Round } from "@type/api";
import type { Bet, RoundSnapshot } from "@type/multiplayer";

import { ANNOUNCE_MS } from "./playback";

/** The round to replay and the local ms its replay started, or null while the outcome isn't known (betting, or a
 *  "settled" push that omits the keyframes). A player who didn't bet gets the dice with no bet fields: a spectator. */
export function toReplay(
	snapshot: RoundSnapshot,
	bet: Bet | null,
	clockOffset: number
): { round: Round; startedAt: number } | null {
	const { outcome, playback, playbackStartsAt } = snapshot;
	if (!outcome || !playback || playbackStartsAt === undefined) return null;
	const { throws: _throws, ...result } = outcome;
	return {
		round: {
			betId: bet?.id,
			colour: bet?.colour,
			stake: bet?.stake,
			payout: bet?.payout,
			active: false, // the server settles a shared round itself
			dice: { ...result, ...playback }
		},
		// Single player's replay starts with the throwing-order announcement; the server's start is when the dice move.
		startedAt: playbackStartsAt - clockOffset - ANNOUNCE_MS
	};
}
