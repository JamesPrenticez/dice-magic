import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GAME_ID } from "@constants/config";
import type { StartMessage } from "@type/api";
import { makeBet, makeMessage, makeRound } from "@utils/roundFixtures";

import {
	addFunds,
	adoptSessionTokenFromUrl,
	connectRounds,
	createSession,
	getBalance,
	getCurrent,
	getHistory,
	getRound,
	initSession,
	placeBet,
	refreshSession,
	setOnSessionExpired
} from "./index";

// The debug helpers refuse to run unless VITE_DEBUG=true, which CI doesn't set.
vi.mock("@constants/config", async importOriginal => ({
	...(await importOriginal<typeof import("@constants/config")>()),
	DEBUG: true
}));

const TOKEN_KEY = `${GAME_ID}.sessionToken`;

const fetchMock = vi.fn();
beforeEach(() => {
	fetchMock.mockReset();
	vi.stubGlobal("fetch", fetchMock);
	localStorage.clear();
	window.history.pushState({}, "", "/");
});

const bearerOf = (callIndex: number) => (fetchMock.mock.calls[callIndex][1].headers as Headers).get("authorization");

const jsonRes = (status: number, body: unknown) => ({
	ok: status >= 200 && status < 300,
	status,
	statusText: "",
	json: async () => body
});

it("createSession stores the token and later calls send it as a bearer header", async () => {
	fetchMock.mockResolvedValueOnce(
		jsonRes(200, {
			sessionToken: "tok-1",
			playerId: "p1",
			currency: "USD",
			balance: "1000.00"
		})
	);
	const session = await createSession();
	expect(session.sessionToken).toBe("tok-1");

	fetchMock.mockResolvedValueOnce(jsonRes(200, { balance: "1000.00", currency: "USD" }));
	await getBalance();
	const headers = fetchMock.mock.calls[1][1].headers as Headers;
	expect(headers.get("authorization")).toBe("Bearer tok-1");
});

it("a 401 fires the session-expired callback and throws", async () => {
	const expired = vi.fn();
	setOnSessionExpired(expired);
	fetchMock.mockResolvedValueOnce(jsonRes(401, { error: { code: "invalid_session", message: "nope" } }));
	await expect(getCurrent()).rejects.toThrow("nope");
	expect(expired).toHaveBeenCalledOnce();
});

it("a network failure normalizes to an ApiError without firing session-expired", async () => {
	const expired = vi.fn();
	setOnSessionExpired(expired);
	fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
	await expect(getBalance()).rejects.toMatchObject({ code: "network_error" });
	expect(expired).not.toHaveBeenCalled();
});

it("refreshSession rotates the stored token", async () => {
	fetchMock.mockResolvedValueOnce(
		jsonRes(200, {
			sessionToken: "tok-2",
			playerId: "p1",
			currency: "USD",
			balance: "1000.00"
		})
	);
	const refreshed = await refreshSession();
	expect(refreshed.sessionToken).toBe("tok-2");

	fetchMock.mockResolvedValueOnce(jsonRes(200, { balance: "1000.00", currency: "USD" }));
	await getBalance();
	const headers = fetchMock.mock.calls[1][1].headers as Headers;
	expect(headers.get("authorization")).toBe("Bearer tok-2");
});

it("adoptSessionTokenFromUrl adopts and strips the token, keeping other params", async () => {
	window.history.pushState({}, "", "/?sessionToken=abc123&other=1");
	expect(adoptSessionTokenFromUrl()).toBe(true);
	expect(window.location.search).toBe("?other=1");

	fetchMock.mockResolvedValueOnce(jsonRes(200, { balance: "1000.00", currency: "USD" }));
	await getBalance();
	const headers = fetchMock.mock.calls[0][1].headers as Headers;
	expect(headers.get("authorization")).toBe("Bearer abc123");
});

it("adoptSessionTokenFromUrl returns false when no token is present", () => {
	window.history.pushState({}, "", "/?other=1");
	expect(adoptSessionTokenFromUrl()).toBe(false);
});

/** The bet the server confirms from `play`. */
const placed = { roundId: "r1", bet: makeBet({ colour: "blue", stake: "5.00" }), metadata: { balance: "0" } };

it("placeBet wraps the stake and colour in the start envelope and resolves to the confirmed bet", async () => {
	const start: StartMessage = { stake: "5.00", colour: "blue" };
	fetchMock.mockResolvedValueOnce(jsonRes(200, { roundId: "r1", message: placed }));

	expect(await placeBet(start)).toEqual(placed);
	const [url, init] = fetchMock.mock.calls[0];
	expect(url).toContain("/api/game/play");
	expect(JSON.parse(init.body as string)).toEqual({
		message: { start: { stake: "5.00", colour: "blue" } }
	});
});

it("a second placeBet is rejected while the first is still in flight", async () => {
	let release!: (v: unknown) => void;
	fetchMock.mockImplementationOnce(() => new Promise(r => (release = r)));

	const first = placeBet({ stake: "5.00", colour: "red" });
	await expect(placeBet({ stake: "5.00", colour: "green" })).rejects.toMatchObject({
		code: "request_in_flight"
	});

	release(jsonRes(200, { roundId: "r1", message: placed }));
	await first;
	expect(fetchMock).toHaveBeenCalledOnce();

	// lock released — a later call goes through
	fetchMock.mockResolvedValueOnce(jsonRes(200, { roundId: "r1", message: placed }));
	await placeBet({ stake: "5.00", colour: "green" });
	expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("placeBet surfaces the server's betting_closed refusal", async () => {
	fetchMock.mockResolvedValueOnce(jsonRes(409, { error: { code: "betting_closed", message: "closed" } }));
	await expect(placeBet({ stake: "1.00", colour: "red" })).rejects.toMatchObject({
		status: 409,
		code: "betting_closed"
	});
});

it("getRound requests the round endpoint", async () => {
	fetchMock.mockResolvedValueOnce(jsonRes(200, makeRound({ phase: "results" })));
	const round = await getRound("r1");
	expect(round.phase).toBe("results");
	expect(fetchMock.mock.calls[0][0]).toContain("/api/game/round/r1");
});

it("getHistory requests the history endpoint", async () => {
	fetchMock.mockResolvedValueOnce(jsonRes(200, { bets: [] }));
	expect(await getHistory()).toEqual({ bets: [] });
	expect(fetchMock.mock.calls[0][0]).toContain("/api/game/history");
});

it("addFunds posts the amount with the session token and returns the new balance", async () => {
	await withToken();
	fetchMock.mockResolvedValueOnce(jsonRes(200, { balance: "1100.00", currency: "USD" }));

	expect(await addFunds("100.00")).toEqual({ balance: "1100.00", currency: "USD" });

	const [url, init] = fetchMock.mock.calls[1];
	expect(url).toContain("/api/debug/add-funds");
	expect(JSON.parse(init.body as string)).toEqual({ amount: "100.00" });
	expect((init.headers as Headers).get("authorization")).toBe("Bearer ws-tok");
});

// --- The round socket ---

class FakeSocket {
	static instances: FakeSocket[] = [];
	onopen: (() => void) | null = null;
	onmessage: ((e: { data: string }) => void) | null = null;
	onclose: (() => void) | null = null;
	close = vi.fn();
	constructor(public url: string) {
		FakeSocket.instances.push(this);
	}
}
const lastSocket = () => FakeSocket.instances[FakeSocket.instances.length - 1];

const socketHandlers = () => ({ onMessage: vi.fn(), onStatus: vi.fn() });

async function withToken() {
	fetchMock.mockResolvedValueOnce(
		jsonRes(200, { sessionToken: "ws-tok", playerId: "p", currency: "USD", balance: "1.00" })
	);
	await createSession();
}

describe("connectRounds", () => {
	beforeEach(() => {
		FakeSocket.instances = [];
		vi.stubGlobal("WebSocket", FakeSocket);
		vi.useFakeTimers();
	});
	afterEach(() => vi.useRealTimers());

	it("connects to /ws with the session token and reports the status", async () => {
		await withToken();
		const handlers = socketHandlers();
		connectRounds(handlers);

		expect(lastSocket().url).toMatch(/^ws:\/\/.*\/ws\?token=ws-tok$/);
		lastSocket().onopen?.();
		expect(handlers.onStatus).toHaveBeenLastCalledWith(true);
	});

	it("passes round messages through and ignores anything else", async () => {
		await withToken();
		const handlers = socketHandlers();
		connectRounds(handlers);

		const message = makeMessage();
		lastSocket().onmessage?.({ data: JSON.stringify(message) });
		lastSocket().onmessage?.({ data: "not json" });
		lastSocket().onmessage?.({ data: JSON.stringify({ hello: "world" }) });

		expect(handlers.onMessage).toHaveBeenCalledOnce();
		expect(handlers.onMessage).toHaveBeenCalledWith(message);
	});

	it("reconnects with backoff after a drop, and starts the backoff over once it is back", async () => {
		await withToken();
		const handlers = socketHandlers();
		connectRounds(handlers);
		expect(FakeSocket.instances).toHaveLength(1);

		lastSocket().onclose?.();
		expect(handlers.onStatus).toHaveBeenLastCalledWith(false);
		vi.advanceTimersByTime(999);
		expect(FakeSocket.instances).toHaveLength(1);
		vi.advanceTimersByTime(1);
		expect(FakeSocket.instances).toHaveLength(2);

		lastSocket().onclose?.(); // second failure in a row waits twice as long
		vi.advanceTimersByTime(1999);
		expect(FakeSocket.instances).toHaveLength(2);
		vi.advanceTimersByTime(1);
		expect(FakeSocket.instances).toHaveLength(3);

		lastSocket().onopen?.(); // connected again — backoff resets
		lastSocket().onclose?.();
		vi.advanceTimersByTime(1000);
		expect(FakeSocket.instances).toHaveLength(4);
	});

	it("stops for good once closed", async () => {
		await withToken();
		const close = connectRounds(socketHandlers());
		const socket = lastSocket();

		close();
		expect(socket.close).toHaveBeenCalledOnce();
		socket.onclose?.();
		vi.advanceTimersByTime(60_000);
		expect(FakeSocket.instances).toHaveLength(1);
	});
});

// --- Session lifecycle ---

const current = (body: Partial<Record<string, unknown>> = {}) =>
	jsonRes(200, { balance: "1000.00", currency: "USD", round: makeRound(), bet: null, ...body });

it("createSession persists the token to localStorage; a 401 clears it", async () => {
	fetchMock.mockResolvedValueOnce(
		jsonRes(200, {
			sessionToken: "tok-1",
			playerId: "p1",
			currency: "USD",
			balance: "1000.00"
		})
	);
	await createSession();
	expect(localStorage.getItem(TOKEN_KEY)).toBe("tok-1");

	fetchMock.mockResolvedValueOnce(jsonRes(401, { error: { code: "invalid_session", message: "nope" } }));
	await expect(getBalance()).rejects.toThrow("nope");
	expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
});

it("initSession adopts a launch-URL token and strips it, then reads current state", async () => {
	window.history.pushState({}, "", "/?sessionToken=url-tok");
	fetchMock.mockResolvedValueOnce(current());

	const state = await initSession();

	expect(state.balance).toBe("1000.00");
	expect(window.location.search).toBe("");
	expect(localStorage.getItem(TOKEN_KEY)).toBe("url-tok");
	expect(fetchMock.mock.calls[0][0]).toContain("/api/game/current");
	expect(bearerOf(0)).toBe("Bearer url-tok");
});

it("initSession restores a persisted token without minting a new session", async () => {
	localStorage.setItem(TOKEN_KEY, "stored-tok");
	fetchMock.mockResolvedValueOnce(current({ round: makeRound({ roundId: "r9" }), bet: makeBet({ roundId: "r9" }) }));

	const state = await initSession();

	expect(state.round.roundId).toBe("r9");
	expect(state.bet?.roundId).toBe("r9");
	expect(fetchMock).toHaveBeenCalledOnce();
	expect(bearerOf(0)).toBe("Bearer stored-tok");
});

it("initSession mints a fresh session when the persisted token is expired", async () => {
	localStorage.setItem(TOKEN_KEY, "stale-tok");
	fetchMock
		.mockResolvedValueOnce(jsonRes(401, { error: { code: "invalid_session", message: "expired" } }))
		.mockResolvedValueOnce(
			jsonRes(200, {
				sessionToken: "fresh-tok",
				playerId: "p2",
				currency: "USD",
				balance: "1000.00"
			})
		)
		.mockResolvedValueOnce(current());

	await initSession();

	expect(fetchMock.mock.calls[1][0]).toContain("/api/session");
	expect(bearerOf(2)).toBe("Bearer fresh-tok");
	expect(localStorage.getItem(TOKEN_KEY)).toBe("fresh-tok");
});

it("initSession mints a fresh session when nothing is stored", async () => {
	fetchMock
		.mockResolvedValueOnce(
			jsonRes(200, {
				sessionToken: "new-tok",
				playerId: "p3",
				currency: "USD",
				balance: "1000.00"
			})
		)
		.mockResolvedValueOnce(current());

	await initSession();

	expect(fetchMock.mock.calls[0][0]).toContain("/api/session");
	expect(fetchMock.mock.calls[1][0]).toContain("/api/game/current");
});

it("initSession propagates a non-401 failure while validating a restored token", async () => {
	localStorage.setItem(TOKEN_KEY, "stored-tok");
	fetchMock.mockResolvedValueOnce(jsonRes(500, { error: { code: "server_error", message: "boom" } }));

	await expect(initSession()).rejects.toThrow("boom");
	expect(fetchMock).toHaveBeenCalledOnce();
});
