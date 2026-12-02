// The single-player backend: Stake's RGS wallet API (docs/ARCHITECTURE.md §7), served by Stake in production and by
// the mock in server/ in dev. Knows its wire shapes (integer micro-unit money, `mode`, `state` events) and the URLs.
// Reached only through the facade in ./index.ts.

import { API_BASE_URL, GAME_ID } from "@constants/config";
import { COLOURS } from "@constants/dice";
import type {
	AuthenticateResponse,
	Balance,
	BalanceResponse,
	Colour,
	CurrentResponse,
	DiceRoundEvent,
	PlayResponse,
	PlayResult,
	ReplayRound,
	RgsBalance,
	RgsReplay,
	RgsRound,
	Round,
	SessionResponse,
	StartMessage
} from "@type/api";
import type { ReplayParams } from "@utils/replay";

import { createDebugApi } from "./debug";
import { ApiError, notifySessionExpired, postInit, requestJson, whileBooting } from "./shared";

// Persisted so a page reload restores the session instead of minting a new one. Stake launches the game with
// `?sessionID=` in the URL, which wins; the stored ID is only the dev mock's own.
const SESSION_KEY = `${GAME_ID}.sessionID`;
const MICRO = 1_000_000;

function readStoredSession(): string | null {
	try {
		return localStorage.getItem(SESSION_KEY);
	} catch {
		return null;
	}
}

let sessionID: string | null = readStoredSession();

function setSession(next: string | null) {
	sessionID = next;
	try {
		if (next) localStorage.setItem(SESSION_KEY, next);
		else localStorage.removeItem(SESSION_KEY);
	} catch {
		// Storage disabled (private mode): the session still works for this tab, it just won't survive a reload.
	}
}

/** Where the RGS lives: Stake passes `rgs_url` (a host, no scheme) in the launch URL; in dev it is the mock server. */
function rgsBase(): string {
	const host = new URLSearchParams(window.location.search).get("rgs_url");
	return host ? `https://${host}` : API_BASE_URL;
}

/**
 * The RGS has no "bad session" code: an unknown, unauthenticated or expired session is `ERR_VAL`, the same code as a
 * bad amount or a round already running. Only these two calls take nothing but the session, so only there does `ERR_VAL`
 * mean the session is dead.
 */
const SESSION_CHECK_PATHS = ["/wallet/authenticate", "/wallet/balance"];
const isStaleSession = (path: string, err: unknown) =>
	err instanceof ApiError && err.code === "ERR_VAL" && SESSION_CHECK_PATHS.includes(path);

async function post<T>(path: string, body: unknown = {}, headers: Record<string, string> = {}): Promise<T> {
	try {
		return await requestJson<T>(`${rgsBase()}${path}`, postInit(body, headers));
	} catch (err) {
		if (isStaleSession(path, err)) {
			setSession(null); // stale session — next initSession() mints a fresh one
			notifySessionExpired();
		}
		throw err;
	}
}

/** A wallet call: the RGS wants the sessionID in every body. */
const wallet = <T>(path: string, body: object = {}) => post<T>(path, { sessionID, ...body });

// --- Money: the wire is integer micro-units, the client's money is a decimal string ---

const fromMicro = (micro: number): string => (micro / MICRO).toFixed(2);
const toMicro = (decimal: string): number => Math.round(Number(decimal) * 100) * 10_000;
const balanceOf = ({ amount, currency }: RgsBalance): Balance => ({ balance: fromMicro(amount), currency });

function toRound(round: RgsRound): Round {
	const dice = round.state.find((e): e is DiceRoundEvent => e.type === "diceRound");
	if (!dice) throw new ApiError(0, "bad_round", "The round has no dice to replay");
	const { index: _index, type: _type, id: simId, ...replay } = dice;
	return {
		betId: round.betID,
		simId,
		colour: round.mode,
		stake: fromMicro(round.amount),
		payout: fromMicro(round.payout),
		payoutMultiplier: round.payoutMultiplier,
		active: round.active,
		dice: replay
	};
}

/**
 * Fetches a finished round for bet replay. No session: the link is shareable, so this makes no wallet call. The payout
 * is the stake times the multiplier the RGS returns, in whole micro-units.
 */
export async function getReplay({ game, version, mode, event, amount }: ReplayParams): Promise<ReplayRound> {
	if (!game || !version || !event || !COLOURS.includes(mode as Colour)) {
		throw new ApiError(0, "bad_replay", "The replay link is incomplete");
	}
	const path = [game, version, mode, event].map(encodeURIComponent).join("/");
	const {
		payoutMultiplier,
		costMultiplier,
		state = []
	} = await requestJson<RgsReplay>(`${rgsBase()}/bet/replay/${path}`, { method: "GET" });
	const round = toRound({
		betID: `replay-${event}`,
		mode: mode as Colour,
		amount,
		payoutMultiplier,
		payout: Math.round(amount * payoutMultiplier),
		active: false,
		state
	});
	return { ...round, costMultiplier, payoutMultiplier };
}

// --- Session ---

/** Dev only: the mock server's launch. Its token is the sessionID. Production never calls this. */
export async function createSession(): Promise<SessionResponse> {
	const session = await post<SessionResponse>("/api/session");
	setSession(session.sessionToken);
	return session;
}

/** Balance plus the round to resume. The server's answer is the only truth (§30). */
export async function getCurrent(): Promise<CurrentResponse> {
	const res = await wallet<AuthenticateResponse>("/wallet/authenticate");
	return { ...balanceOf(res.balance), round: res.round ? toRound(res.round) : null };
}

/**
 * Boot-time session bring-up. In order: the `?sessionID=` Stake launched us with; else a stored one that still
 * works; else (dev mock) mint a fresh session. Always resolves to the authoritative current state.
 */
export const initSession = (): Promise<CurrentResponse> => whileBooting(bringUpSession);

async function bringUpSession(): Promise<CurrentResponse> {
	const fromUrl = new URLSearchParams(window.location.search).get("sessionID");
	if (fromUrl) {
		setSession(fromUrl);
		return getCurrent();
	}
	if (sessionID) {
		try {
			return await getCurrent();
		} catch (err) {
			// A stale session is ERR_VAL (already cleared). Anything else (network, 500) is the caller's to handle.
			if (!isStaleSession("/wallet/authenticate", err)) throw err;
		}
	}
	await createSession();
	return getCurrent();
}

export async function getBalance(): Promise<Balance> {
	return balanceOf((await wallet<BalanceResponse>("/wallet/balance")).balance);
}

// One /wallet/play request at a time — a double-click or a retry storm must not fire a second bet.
// ponytail: single in-process flag — a client only ever has one play call outstanding.
let playInFlight = false;

/** Places a bet on a colour: debits the stake and returns the round to replay. Rejects with `ERR_IPB` if the
 *  balance is short, `ERR_VAL` for an invalid bet or a round already in progress, `ERR_GLE` over a gambling limit and
 *  `ERR_ACT` (429) to retry shortly; a 423 means new bets are paused. */
export async function placeBet({ stake, colour }: StartMessage): Promise<PlayResult> {
	if (playInFlight) throw new ApiError(0, "request_in_flight", "A play request is already in flight");
	playInFlight = true;
	try {
		const res = await wallet<PlayResponse>("/wallet/play", { amount: toMicro(stake), mode: colour });
		return { ...balanceOf(res.balance), round: toRound(res.round) };
	} finally {
		playInFlight = false;
	}
}

/** Ends the round, which pays it. Returns the new balance. */
export async function endRound(): Promise<Balance> {
	return balanceOf((await wallet<BalanceResponse>("/wallet/end-round")).balance);
}

export const { forceOutcome, simulateConditions, addFunds, resetBalance, resetSession, getDebugState } = createDebugApi(
	rgsBase,
	() => sessionID,
	post
);
