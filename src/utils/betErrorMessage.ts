import { ApiError } from "@api";

const MESSAGES: Record<string, string> = {
	ERR_IPB: "Insufficient funds",
	ERR_VAL: "A round is already in progress",
	network_error: "Connection problem, try again",
	request_in_flight: "Bet already being placed"
};

/** The short, player-facing reason a bet was refused. */
export function betErrorMessage(error: unknown): string {
	if (error instanceof ApiError && MESSAGES[error.code]) return MESSAGES[error.code];
	return "Could not place bet, try again";
}
