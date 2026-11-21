import { ApiError } from "@api";

const MESSAGES: Record<string, string> = {
	ERR_IPB: "Insufficient funds",
	// The RGS uses ERR_VAL for a round already running, a bad amount and a dead session alike.
	ERR_VAL: "Bet refused, finish the round or reload the game",
	ERR_GLE: "Bet limit reached",
	ERR_ACT: "Too many requests, try again shortly",
	ERR_GEN: "Server problem, try again",
	network_error: "Connection problem, try again",
	request_in_flight: "Bet already being placed"
};

/** HTTP 423 on /wallet/play carries no ERR_* body: new bets are paused (maintenance). */
const BETS_PAUSED = 423;

/** The short, player-facing reason a bet was refused. */
export function betErrorMessage(error: unknown): string {
	if (error instanceof ApiError) {
		if (error.status === BETS_PAUSED) return "Betting is paused, try again later";
		if (MESSAGES[error.code]) return MESSAGES[error.code];
	}
	return "Could not place bet, try again";
}
