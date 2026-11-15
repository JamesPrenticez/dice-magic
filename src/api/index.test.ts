import { beforeEach, expect, it, vi } from "vitest";

import { GAME_ID } from "@constants/config";
import type { StartMessage } from "@type/api";

import {
	adoptSessionTokenFromUrl,
	completeRound,
	createSession,
	getBalance,
	getCurrent,
	getHistory,
	getRound,
	initSession,
	refreshSession,
	setOnSessionExpired,
	startRound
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

/** A round as the server sends it back from `start` and `complete`. */
const roundResult = {
	roundId: "r1",
	stake: "5.00",
	outcome: { multiplier: "1.50" },
	payout: { total: "7.50", wagered: "5.00", net: "2.50" },
	metadata: { balance: "0" }
};

it("startRound wraps the stake in the start envelope and resolves to the result", async () => {
	const start: StartMessage = { stake: "5.00" };
	fetchMock.mockResolvedValueOnce(jsonRes(200, { roundId: "r1", message: roundResult }));

	expect(await startRound(start)).toEqual(roundResult);
	const [url, init] = fetchMock.mock.calls[0];
	expect(url).toContain("/api/game/play");
	expect(JSON.parse(init.body as string)).toEqual({
		message: { start: { stake: "5.00" } }
	});
});

it("completeRound wraps the roundId in the complete envelope", async () => {
	const result = roundResult;
	fetchMock.mockResolvedValueOnce(jsonRes(200, { roundId: "r1", message: result }));

	expect(await completeRound("r1")).toEqual(result);
	const [, init] = fetchMock.mock.calls[0];
	expect(JSON.parse(init.body as string)).toEqual({
		message: { complete: { roundId: "r1" } }
	});
});

it("a second play call is rejected while the first is still in flight", async () => {
	let release!: (v: unknown) => void;
	fetchMock.mockImplementationOnce(() => new Promise(r => (release = r)));

	const first = startRound({ stake: "5.00" });
	await expect(completeRound("r1")).rejects.toMatchObject({
		code: "request_in_flight"
	});

	release(
		jsonRes(200, {
			roundId: "r1",
			message: roundResult
		})
	);
	await first;
	expect(fetchMock).toHaveBeenCalledOnce();

	// lock released — a later call goes through
	fetchMock.mockResolvedValueOnce(jsonRes(200, { roundId: "r1", message: { roundId: "r1" } }));
	await completeRound("r1");
	expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("getRound requests the round detail endpoint", async () => {
	fetchMock.mockResolvedValueOnce(
		jsonRes(200, {
			roundId: "r1",
			status: "completed",
			stake: "5.00",
			outcome: roundResult.outcome,
			payout: roundResult.payout
		})
	);
	const detail = await getRound("r1");
	expect(detail.status).toBe("completed");
	expect(detail.outcome).toEqual(roundResult.outcome);
	expect(fetchMock.mock.calls[0][0]).toContain("/api/game/round/r1");
});

it("getHistory requests the history endpoint", async () => {
	fetchMock.mockResolvedValueOnce(jsonRes(200, { rounds: [] }));
	expect(await getHistory()).toEqual({ rounds: [] });
	expect(fetchMock.mock.calls[0][0]).toContain("/api/game/history");
});

// --- Session lifecycle ---

const current = (body: Partial<Record<string, unknown>> = {}) =>
	jsonRes(200, { balance: "1000.00", currency: "USD", active: false, ...body });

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
	fetchMock.mockResolvedValueOnce(current({ active: true, roundId: "r9", stake: "5.00" }));

	const state = await initSession();

	expect(state.roundId).toBe("r9");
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
