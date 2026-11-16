// Authenticated game endpoints (§5, §8, §9, §14). Rounds are shared: one global round (roundLoop.ts) that every
// player bets on and watches over the websocket (ws.ts). POST /api/game/play is the single envelope for betting —
// `start` places (or replaces) the caller's one bet on the current round. There is no `complete`: the server settles
// every round itself, whether or not anyone is connected.

import { config } from "../config.ts";
import { HttpError, route } from "../http.ts";
import { toCents } from "../money.ts";
import { hashSeed } from "../rng.ts";
import { roundLoop } from "../roundLoop.ts";
import { rollDiceRound } from "../rounds.ts";
import { requireSession } from "../sessions.ts";

const MIN_BET_CENTS = toCents(config.minBet);
const MAX_BET_CENTS = toCents(config.maxBet);

function validateStake(stake: unknown): number {
	const cents = typeof stake === "string" ? toCents(stake) : NaN;
	if (!(cents > 0)) throw new HttpError(400, "invalid_bet", `Invalid stake: ${String(stake)}`);
	if (cents < MIN_BET_CENTS || cents > MAX_BET_CENTS) {
		throw new HttpError(400, "invalid_bet", `Stake ${stake} is outside the ${config.minBet}–${config.maxBet} limit`);
	}
	return cents;
}

route("GET", "/api/game/balance", ctx => {
	const session = requireSession(ctx);
	return { balance: session.balance, currency: session.currency };
});

// The current round and the caller's bet on it — the HTTP twin of the snapshot a websocket connect delivers.
route("POST", "/api/game/current", ctx => {
	const session = requireSession(ctx);
	return {
		balance: session.balance,
		currency: session.currency,
		round: roundLoop.snapshot(),
		bet: roundLoop.betFor(session.playerId) ?? null
	};
});

route("POST", "/api/game/play", ctx => {
	const session = requireSession(ctx);
	const message = (ctx.body as { message?: Record<string, unknown> } | undefined)?.message;
	const start = message?.start as { stake?: unknown; colour?: unknown } | undefined;
	if (!start || typeof start !== "object" || Object.keys(message ?? {}).length !== 1) {
		throw new HttpError(400, "invalid_message", "message must contain exactly one start: { stake, colour }");
	}
	const bet = roundLoop.placeBet(session, validateStake(start.stake), String(start.colour));
	return { message: { roundId: bet.roundId, bet, metadata: { balance: "0" } }, roundId: bet.roundId };
});

// A round by id: the current one, or a recently settled one (with its server seed revealed, so it can be verified).
route("GET", "/api/game/round/:id", ctx => {
	requireSession(ctx);
	const round = roundLoop.getRound(ctx.params.id);
	if (!round) throw new HttpError(404, "round_not_found", "No such round");
	return round;
});

// Provably-fair check (§36): recompute a round from a seed triple by replaying the physics simulation. Stateless —
// the caller supplies the revealed serverSeed plus the round's clientSeed and nonce, and compares diceOutcome to the
// round's published outcome. Forced (dev-only) rounds won't match by design.
route("POST", "/api/game/verify", ctx => {
	requireSession(ctx);
	const body = (ctx.body ?? {}) as { serverSeed?: unknown; clientSeed?: unknown; nonce?: unknown };
	if (
		typeof body.serverSeed !== "string" ||
		typeof body.clientSeed !== "string" ||
		typeof body.nonce !== "number" ||
		!Number.isInteger(body.nonce) ||
		body.nonce < 0
	) {
		throw new HttpError(
			400,
			"invalid_verify_request",
			"serverSeed and clientSeed must be strings and nonce a non-negative integer"
		);
	}
	return {
		serverSeedHash: hashSeed(body.serverSeed),
		clientSeed: body.clientSeed,
		nonce: body.nonce,
		diceOutcome: rollDiceRound(body.serverSeed, body.clientSeed, body.nonce).outcome
	};
});

route("GET", "/api/game/history", ctx => {
	const session = requireSession(ctx);
	return { bets: roundLoop.historyFor(session.playerId) };
});
