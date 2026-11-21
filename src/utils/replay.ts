// Bet replay (Stake's approval guideline "Game replay"): Stake opens a finished round with `?replay=true` plus the
// round's coordinates, and the game plays it back without a session, a wallet or a bet.

import { GAME_ID } from "@constants/config";
import type { Round } from "@type/api";

/** What a replay launch asks for. */
export interface ReplayParams {
	game: string;
	version: string;
	/** The colour bet on. */
	mode: string;
	/** The simulation id to replay. */
	event: string;
	/** The bet's stake in micro-units (1_000_000 = 1.00): the launch's `amount`, else DEFAULT_REPLAY_AMOUNT. */
	amount: number;
	/** ISO code to show money in. */
	currency: string;
}

/** `amount` and `currency` are optional in the launch and must never break it: a missing or invalid one falls back to these. */
export const DEFAULT_REPLAY_AMOUNT = 1_000_000;
export const DEFAULT_REPLAY_CURRENCY = "USD";

/** The replay the page was launched for, or null for a normal launch. A replay with a required param missing is still a
 *  replay: it shows an error rather than falling through to normal play. */
export function readReplayParams(search: string): ReplayParams | null {
	const query = new URLSearchParams(search);
	if (query.get("replay") !== "true") return null;

	const amount = Number(query.get("amount"));
	const currency = query.get("currency") ?? "";
	return {
		game: query.get("game") ?? "",
		version: query.get("version") ?? "",
		mode: query.get("mode") ?? "",
		event: query.get("event") ?? "",
		amount: Number.isSafeInteger(amount) && amount > 0 ? amount : DEFAULT_REPLAY_AMOUNT,
		currency: /^[A-Za-z]{3}$/.test(currency) ? currency.toUpperCase() : DEFAULT_REPLAY_CURRENCY
	};
}

/** Stake hosts a game at `/{GameID}/{GameVersion}/index.html`, which is what a replay names as `game` and `version`.
 *  Anywhere else (the dev mock, which ignores both) falls back to our own id and version 1. */
function launchCoordinates(pathname: string): Pick<ReplayParams, "game" | "version"> {
	const [game, version] = pathname.match(/^\/([^/]+)\/([^/]+)\//)?.slice(1) ?? [GAME_ID, "1"];
	return { game, version };
}

/** The replay of a finished round the player just played, for opening it in game; null when the round has no
 *  simulation id to name (a shared round, or none played). */
export function replayParamsFor(
	{ simId, colour, stake }: Pick<Round, "simId" | "colour" | "stake">,
	currency: string,
	pathname = window.location.pathname
): ReplayParams | null {
	if (simId === undefined || !colour || !stake) return null;
	return {
		...launchCoordinates(pathname),
		mode: colour,
		event: String(simId),
		amount: Math.round(Number(stake) * 100) * 10_000,
		currency
	};
}

/** Fixed for the life of the page, like the game mode. */
export const REPLAY: ReplayParams | null = readReplayParams(window.location.search);
