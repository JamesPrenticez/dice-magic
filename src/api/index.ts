// The single wire boundary (docs/ARCHITECTURE.md §7). This is the ONLY file in src/ that knows Stake's RGS shapes
// (integer micro-unit money, `mode`, `state` events), the URLs and `fetch`. Stores and components call the typed
// helpers below and only ever see decimal-string money and the `Round` domain type.

import { API_BASE_URL, DEBUG, GAME_ID } from "@constants/config";
import type {
	AuthenticateResponse,
	Balance,
	BalanceResponse,
	CurrentResponse,
	DebugStateResponse,
	DiceRoundEvent,
	ForcedOutcome,
	PlayResponse,
	PlayResult,
	RgsBalance,
	RgsErrorBody,
	RgsRound,
	Round,
	SessionResponse,
	StartMessage
} from "@type/api";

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

/** Notified when the server rejects our session. Consumed by StoreSync, so no store imports this layer. */
export let onSessionExpired: (() => void) | null = null;
export function setOnSessionExpired(fn: () => void) {
	onSessionExpired = fn;
}

export class ApiError extends Error {
	constructor(
		public status: number,
		public code: string,
		message: string
	) {
		super(message);
	}
}

/** The RGS answers `{ error: "ERR_*", message }`; the mock's own /api routes answer `{ error: { code, message } }`. */
function errorOf(data: unknown): { code?: string; message?: string } {
	const body = data as Partial<RgsErrorBody> & { error?: unknown };
	if (typeof body?.error === "string") return { code: body.error, message: body.message };
	const nested = body?.error as { code?: string; message?: string } | undefined;
	return { code: nested?.code, message: nested?.message };
}

async function post<T>(path: string, body: unknown = {}, headers: Record<string, string> = {}): Promise<T> {
	let res: Response;
	try {
		res = await fetch(`${rgsBase()}${path}`, {
			method: "POST",
			headers: { "content-type": "application/json", ...headers },
			body: JSON.stringify(body)
		});
	} catch (err) {
		throw new ApiError(0, "network_error", err instanceof Error ? err.message : "Network request failed");
	}
	const data = await res.json().catch(() => null);

	if (!res.ok) {
		const { code, message } = errorOf(data);
		if (code === "ERR_IS") {
			setSession(null); // stale session — next initSession() mints a fresh one
			onSessionExpired?.();
		}
		throw new ApiError(res.status, code ?? "unknown", message ?? res.statusText);
	}
	return data as T;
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
	const { index: _index, type: _type, id: _id, ...replay } = dice;
	return {
		betId: round.betID,
		colour: round.mode,
		stake: fromMicro(round.amount),
		payout: fromMicro(round.payout),
		active: round.active,
		dice: replay
	};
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
export async function initSession(): Promise<CurrentResponse> {
	const fromUrl = new URLSearchParams(window.location.search).get("sessionID");
	if (fromUrl) {
		setSession(fromUrl);
		return getCurrent();
	}
	if (sessionID) {
		try {
			return await getCurrent();
		} catch (err) {
			// A stale session is ERR_IS (already cleared). Anything else (network, 500) is the caller's to handle.
			if (!(err instanceof ApiError) || err.code !== "ERR_IS") throw err;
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
 *  balance is short and `ERR_VAL` if a round is already in progress. */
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

// --- Dev controls. No-op unless VITE_DEBUG=true; the routes don't exist on a production server anyway.
// Unauthenticated by design (the gate is VITE_DEBUG) except add-funds, which has to know whose wallet. ---

function debugPost<T>(path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
	if (!DEBUG) throw new ApiError(0, "debug_disabled", "Debug controls require VITE_DEBUG=true");
	return post<T>(path, body ?? {}, headers);
}

/** Only pick rounds this colour wins alone; `{}` clears the override. */
export function forceOutcome(outcome: ForcedOutcome): Promise<DebugStateResponse> {
	return debugPost<DebugStateResponse>("/api/debug/force-outcome", outcome);
}

/** Arm simulated latency/errors; pass only the fields you want to change. */
export function simulateConditions(sim: { latencyMs?: number; errorRate?: number }): Promise<DebugStateResponse> {
	return debugPost<DebugStateResponse>("/api/debug/simulate", sim);
}

/** Credit the caller's own wallet with `amount` (a decimal string) and return the new balance. */
export function addFunds(amount: string): Promise<Balance> {
	return debugPost<Balance>("/api/debug/add-funds", { amount }, { authorization: `Bearer ${sessionID}` });
}

/** Reset every dev wallet — omit `balance` for the configured starting amount. */
export function resetBalance(balance?: string): Promise<{ ok: true }> {
	return debugPost<{ ok: true }>("/api/debug/reset-balance", balance ? { balance } : {});
}

/** Drop every session; the current one dies and the client re-launches. */
export function resetSession(): Promise<{ ok: true }> {
	return debugPost<{ ok: true }>("/api/debug/reset-session");
}

export async function getDebugState(): Promise<DebugStateResponse> {
	if (!DEBUG) throw new ApiError(0, "debug_disabled", "Debug controls require VITE_DEBUG=true");
	const res = await fetch(`${rgsBase()}/api/debug/state`);
	return (await res.json()) as DebugStateResponse;
}
