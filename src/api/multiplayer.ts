// The multiplayer backend: our own RGS (`VITE_GAME_MODE=multi`). One shared timed round that every player bets on,
// pushed over a websocket; HTTP is only for the session, the bet and the balance. Reached only through the facade in
// ./index.ts. Wire shapes: src/types/multiplayer.ts.

import { API_BASE_URL, GAME_ID } from "@constants/config";
import type { Balance, CurrentResponse, PlayResult, SessionResponse, StartMessage } from "@type/api";
import type { MpBalanceResponse, MpPlayResponse, RoundMessage } from "@type/multiplayer";

import { createDebugApi } from "./debug";
import { ApiError, notifySessionExpired, postInit, requestJson, whileBooting } from "./shared";

// Persisted so a page reload restores the session instead of minting a new one.
// Same key as the Stake adapter (stake.ts): both modes share one server session, hence one wallet.
const TOKEN_KEY = `${GAME_ID}.sessionID`;

function readStoredToken(): string | null {
	try {
		return localStorage.getItem(TOKEN_KEY);
	} catch {
		return null;
	}
}

let sessionToken: string | null = readStoredToken();

function setToken(next: string | null) {
	sessionToken = next;
	try {
		if (next) localStorage.setItem(TOKEN_KEY, next);
		else localStorage.removeItem(TOKEN_KEY);
	} catch {
		// Storage disabled (private mode): the session still works for this tab, it just won't survive a reload.
	}
}

async function request<T>(path: string, init: RequestInit = {}, auth = true): Promise<T> {
	const headers = { ...(init.headers as Record<string, string>) };
	if (auth && sessionToken) headers.authorization = `Bearer ${sessionToken}`;
	try {
		return await requestJson<T>(`${API_BASE_URL}${path}`, { ...init, headers });
	} catch (err) {
		if (err instanceof ApiError && err.status === 401) {
			setToken(null); // stale token — next initSession() mints a fresh one
			notifySessionExpired();
		}
		throw err;
	}
}

const post = <T>(path: string, body: unknown = {}, headers: Record<string, string> = {}) =>
	request<T>(path, postInit(body, headers), false);

/** Dev only: the mock launch. Production multiplayer is launched with `?sessionToken=` in the URL. */
export async function createSession(): Promise<SessionResponse> {
	const session = await request<SessionResponse>("/api/session", { method: "POST" }, false);
	setToken(session.sessionToken);
	return session;
}

/** Adopts `?sessionToken=` from the launch URL and strips it from the address bar. Returns whether one was found. */
function adoptSessionTokenFromUrl(): boolean {
	const url = new URL(window.location.href);
	const token = url.searchParams.get("sessionToken");
	if (!token) return false;
	setToken(token);
	url.searchParams.delete("sessionToken");
	window.history.replaceState({}, "", url);
	return true;
}

export async function getBalance(): Promise<Balance> {
	const { balance, currency } = await request<MpBalanceResponse>("/api/game/balance");
	return { balance, currency };
}

/** The shared round arrives over the socket (which sends a full snapshot on every connect), so there is none to resume. */
export async function getCurrent(): Promise<CurrentResponse> {
	return { ...(await getBalance()), round: null };
}

/** Boot-time session bring-up: the URL's token, else a stored one that still works, else a fresh dev session. */
export const initSession = (): Promise<CurrentResponse> => whileBooting(bringUpSession);

async function bringUpSession(): Promise<CurrentResponse> {
	if (adoptSessionTokenFromUrl()) return getCurrent();
	if (sessionToken) {
		try {
			return await getCurrent();
		} catch (err) {
			// A stale token 401s (already cleared). Anything else (network, 500) is the caller's to handle.
			if (!(err instanceof ApiError) || err.status !== 401) throw err;
		}
	}
	await createSession();
	return getCurrent();
}

// One /api/game/play request at a time — a double-click or a retry storm must not fire a second bet.
// ponytail: single in-process flag — a client only ever has one play call outstanding.
let playInFlight = false;

/** Places the bet on the current round, or replaces it while betting is open. Rejects with `betting_closed` after. */
export async function placeBet(start: StartMessage): Promise<PlayResult> {
	if (playInFlight) throw new ApiError(0, "request_in_flight", "A play request is already in flight");
	playInFlight = true;
	try {
		const res = await request<MpPlayResponse>("/api/game/play", postInit({ message: { start } }));
		// The response's own balance is not authoritative; read it.
		return { ...(await getBalance()), bet: res.message.bet };
	} finally {
		playInFlight = false;
	}
}

/** The server settles a shared round itself, so "ending" it is just reading the paid balance. */
export const endRound = getBalance;

// --- The shared round, pushed over a websocket ---

const WS_BASE_URL = API_BASE_URL.replace(/^http/, "ws");
const RECONNECT_MAX_MS = 10_000;

export interface RoundSocketHandlers {
	onMessage: (message: RoundMessage) => void;
	/** True when the socket opens, false when it drops. */
	onStatus?: (connected: boolean) => void;
}

/**
 * Opens the round socket with the current session token and keeps it open, reconnecting with backoff. Returns a
 * function that closes it for good.
 * ponytail: an expired token just retries at the backoff cap — the next HTTP call 401s and resets the session.
 */
export function connectRounds({ onMessage, onStatus }: RoundSocketHandlers): () => void {
	let socket: WebSocket | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let attempt = 0;
	let closed = false;

	const open = () => {
		if (!sessionToken) return;
		socket = new WebSocket(`${WS_BASE_URL}/ws?token=${encodeURIComponent(sessionToken)}`);
		socket.onopen = () => {
			attempt = 0;
			onStatus?.(true);
		};
		socket.onmessage = event => {
			try {
				const message = JSON.parse(String(event.data)) as RoundMessage;
				if (message?.round?.roundId) onMessage(message);
			} catch {
				// Not a round message — ignore it.
			}
		};
		socket.onclose = () => {
			onStatus?.(false);
			if (!closed) timer = setTimeout(open, Math.min(1000 * 2 ** attempt++, RECONNECT_MAX_MS));
		};
	};

	open();
	return () => {
		closed = true;
		clearTimeout(timer);
		socket?.close();
	};
}

export const { forceOutcome, simulateConditions, addFunds, resetBalance, resetSession, getDebugState } = createDebugApi(
	() => API_BASE_URL,
	() => sessionToken,
	post
);
