import { beforeEach, describe, expect, it, vi } from "vitest";

import { GAME_ID } from "@constants/config";

const TOKEN_KEY = `${GAME_ID}.sessionID`;
const BASE = "http://127.0.0.1:4201";

// The module keeps the token in a variable, so each test loads a fresh copy.
let api: typeof import("./multiplayer");
let shared: typeof import("./shared");
const fetchMock = vi.fn();

const load = async () => {
	vi.resetModules();
	api = await import("./multiplayer");
	shared = await import("./shared");
};

beforeEach(async () => {
	fetchMock.mockReset();
	vi.stubGlobal("fetch", fetchMock);
	localStorage.clear();
	window.history.pushState({}, "", "/");
	await load();
});

const jsonRes = (status: number, body: unknown) => ({
	ok: status >= 200 && status < 300,
	status,
	statusText: "",
	json: async () => body
});
const authOf = (call: number) => fetchMock.mock.calls[call][1].headers.authorization;
const bet = { id: "b1", roundId: "r1", colour: "red", stake: "1.00", status: "open", potentialPayout: "3.80" };

describe("session", () => {
	it("adopts ?sessionToken= from the URL, strips it, and reads the balance with it", async () => {
		window.history.pushState({}, "", "/?sessionToken=from-url");
		fetchMock.mockResolvedValueOnce(jsonRes(200, { balance: "10.00", currency: "USD" }));

		expect(await api.initSession()).toEqual({ balance: "10.00", currency: "USD", round: null });

		expect(authOf(0)).toBe("Bearer from-url");
		expect(window.location.search).toBe("");
		expect(localStorage.getItem(TOKEN_KEY)).toBe("from-url");
	});

	it("mints a dev session when there is nothing stored", async () => {
		fetchMock
			.mockResolvedValueOnce(jsonRes(200, { sessionToken: "dev-1", playerId: "p", currency: "USD", balance: "1.00" }))
			.mockResolvedValueOnce(jsonRes(200, { balance: "1.00", currency: "USD" }));

		await api.initSession();

		expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/api/session`);
		expect(authOf(1)).toBe("Bearer dev-1");
	});

	it("drops a stale token (401), tells the app, and mints a fresh one", async () => {
		localStorage.setItem(TOKEN_KEY, "stale");
		await load();
		const expired = vi.fn();
		shared.setOnSessionExpired(expired);
		fetchMock
			.mockResolvedValueOnce(jsonRes(401, { error: { code: "unauthorized", message: "no" } }))
			.mockResolvedValueOnce(jsonRes(200, { sessionToken: "fresh", playerId: "p", currency: "USD", balance: "1.00" }))
			.mockResolvedValueOnce(jsonRes(200, { balance: "1.00", currency: "USD" }));

		await api.initSession();

		expect(expired).not.toHaveBeenCalled(); // boot replaces the session itself; a phase reset would strand the loader
		expect(localStorage.getItem(TOKEN_KEY)).toBe("fresh");
	});
});

describe("betting", () => {
	beforeEach(async () => {
		localStorage.setItem(TOKEN_KEY, "tok");
		await load();
	});

	it("places the bet on the shared round and reads the real balance afterwards", async () => {
		fetchMock
			.mockResolvedValueOnce(jsonRes(200, { message: { roundId: "r1", bet }, roundId: "r1" }))
			.mockResolvedValueOnce(jsonRes(200, { balance: "99.00", currency: "USD" }));

		const result = await api.placeBet({ stake: "1.00", colour: "red" });

		expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
			message: { start: { stake: "1.00", colour: "red" } }
		});
		expect(result).toEqual({ balance: "99.00", currency: "USD", bet });
		expect(result.round).toBeUndefined();
	});

	it("surfaces a closed betting window as an ApiError", async () => {
		fetchMock.mockResolvedValueOnce(jsonRes(409, { error: { code: "betting_closed", message: "closed" } }));

		await expect(api.placeBet({ stake: "1.00", colour: "red" })).rejects.toMatchObject({ code: "betting_closed" });
	});

	it("endRound only reads the balance — the server settles a shared round", async () => {
		fetchMock.mockResolvedValueOnce(jsonRes(200, { balance: "103.80", currency: "USD" }));

		expect(await api.endRound()).toEqual({ balance: "103.80", currency: "USD" });
	});
});
