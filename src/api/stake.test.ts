import { beforeEach, describe, expect, it, vi } from "vitest";

import { GAME_ID } from "@constants/config";
import type { RgsRound } from "@type/api";

// The debug helpers refuse to run unless VITE_DEBUG=true, which CI doesn't set.
vi.mock("@constants/config", async importOriginal => ({
	...(await importOriginal<typeof import("@constants/config")>()),
	DEBUG: true
}));

const SESSION_KEY = `${GAME_ID}.sessionID`;
const BASE = "http://127.0.0.1:4201";

// The module keeps the session ID in a variable, so each test loads a fresh copy.
let api: typeof import("./stake");
let shared: typeof import("./shared");
const fetchMock = vi.fn();

beforeEach(async () => {
	fetchMock.mockReset();
	vi.stubGlobal("fetch", fetchMock);
	localStorage.clear();
	window.history.pushState({}, "", "/");
	vi.resetModules();
	api = await import("./stake");
	shared = await import("./shared");
});

const jsonRes = (status: number, body: unknown) => ({
	ok: status >= 200 && status < 300,
	status,
	statusText: "",
	json: async () => body
});

const bodyOf = (call: number) => JSON.parse(fetchMock.mock.calls[call][1].body as string);
const urlOf = (call: number) => fetchMock.mock.calls[call][0] as string;

const diceEvent = {
	index: 0,
	type: "diceRound",
	id: 7,
	version: "physics-v1",
	order: ["red", "green", "blue", "purple"],
	dice: [],
	winners: ["red"],
	keyframeHz: 30,
	keyframes: [],
	thrownAt: [0, 1, 2, 3],
	duration: 4
};

const rgsRound = (overrides: Partial<RgsRound> = {}): RgsRound =>
	({
		betID: "bet-1",
		mode: "red",
		amount: 1_000_000,
		payoutMultiplier: 3.8,
		payout: 3_800_000,
		active: true,
		state: [diceEvent, { index: 1, type: "finalWin", amount: 380 }],
		...overrides
	}) as RgsRound;

const authenticated = (round: RgsRound | null = null) =>
	jsonRes(200, { balance: { amount: 1_000_000_000, currency: "USD" }, config: {}, round });

describe("initSession", () => {
	it("authenticates with the sessionID Stake launched the game with", async () => {
		window.history.pushState({}, "", "/?sessionID=stake-1");
		fetchMock.mockResolvedValueOnce(authenticated());

		const current = await api.initSession();

		expect(urlOf(0)).toBe(`${BASE}/wallet/authenticate`);
		expect(bodyOf(0)).toEqual({ sessionID: "stake-1" });
		expect(current).toEqual({ balance: "1000.00", currency: "USD", round: null });
		expect(localStorage.getItem(SESSION_KEY)).toBe("stake-1");
	});

	it("restores a stored session instead of minting a new one", async () => {
		localStorage.setItem(SESSION_KEY, "stored");
		vi.resetModules();
		api = await import("./stake");
		shared = await import("./shared");
		fetchMock.mockResolvedValueOnce(authenticated());

		await api.initSession();

		expect(fetchMock).toHaveBeenCalledOnce();
		expect(bodyOf(0)).toEqual({ sessionID: "stored" });
	});

	it("mints a dev session when there is none, and authenticates with its token", async () => {
		fetchMock
			.mockResolvedValueOnce(
				jsonRes(200, { sessionToken: "dev-1", playerId: "p", currency: "USD", balance: "1000.00" })
			)
			.mockResolvedValueOnce(authenticated());

		await api.initSession();

		expect(urlOf(0)).toBe(`${BASE}/api/session`);
		expect(bodyOf(1)).toEqual({ sessionID: "dev-1" });
		expect(localStorage.getItem(SESSION_KEY)).toBe("dev-1");
	});

	it("drops a stale stored session (ERR_VAL), tells the app, and mints a fresh one", async () => {
		localStorage.setItem(SESSION_KEY, "stale");
		vi.resetModules();
		api = await import("./stake");
		shared = await import("./shared");
		const expired = vi.fn();
		shared.setOnSessionExpired(expired);
		fetchMock
			.mockResolvedValueOnce(jsonRes(400, { error: "ERR_VAL", message: "expired" }))
			.mockResolvedValueOnce(
				jsonRes(200, { sessionToken: "fresh", playerId: "p", currency: "USD", balance: "1000.00" })
			)
			.mockResolvedValueOnce(authenticated());

		await api.initSession();

		expect(expired).not.toHaveBeenCalled(); // boot replaces the session itself; a phase reset would strand the loader
		expect(bodyOf(2)).toEqual({ sessionID: "fresh" });
	});

	it("rethrows anything that is not a stale session", async () => {
		localStorage.setItem(SESSION_KEY, "stored");
		vi.resetModules();
		api = await import("./stake");
		shared = await import("./shared");
		fetchMock.mockResolvedValueOnce(jsonRes(500, { error: "ERR_GEN", message: "boom" }));

		await expect(api.initSession()).rejects.toMatchObject({ status: 500, code: "ERR_GEN" });
	});

	it("talks to the RGS Stake names in rgs_url", async () => {
		window.history.pushState({}, "", "/?sessionID=s&rgs_url=rgs.example.com");
		fetchMock.mockResolvedValueOnce(authenticated());

		await api.initSession();

		expect(urlOf(0)).toBe("https://rgs.example.com/wallet/authenticate");
	});
});

describe("the round", () => {
	beforeEach(async () => {
		window.history.pushState({}, "", "/?sessionID=s1");
		fetchMock.mockResolvedValueOnce(authenticated());
		await api.initSession();
		fetchMock.mockClear();
	});

	it("turns the RGS round into decimal money and a replay without its event bookkeeping", async () => {
		fetchMock.mockResolvedValueOnce(authenticated(rgsRound()));

		const { round } = await api.getCurrent();

		expect(round).toEqual({
			betId: "bet-1",
			simId: 7,
			colour: "red",
			stake: "1.00",
			payout: "3.80",
			payoutMultiplier: 3.8,
			active: true,
			dice: {
				version: "physics-v1",
				order: ["red", "green", "blue", "purple"],
				dice: [],
				winners: ["red"],
				keyframeHz: 30,
				keyframes: [],
				thrownAt: [0, 1, 2, 3],
				duration: 4
			}
		});
	});

	it("rejects a round that carries no dice to replay", async () => {
		fetchMock.mockResolvedValueOnce(authenticated(rgsRound({ state: [] })));
		await expect(api.getCurrent()).rejects.toMatchObject({ code: "bad_round" });
	});

	it("placeBet sends integer micro-units and the colour as the mode, and returns the debited balance", async () => {
		fetchMock.mockResolvedValueOnce(
			jsonRes(200, { balance: { amount: 999_000_000, currency: "USD" }, round: rgsRound() })
		);

		const result = await api.placeBet({ stake: "1.00", colour: "red" });

		expect(urlOf(0)).toBe(`${BASE}/wallet/play`);
		expect(bodyOf(0)).toEqual({ sessionID: "s1", amount: 1_000_000, mode: "red" });
		expect(result).toMatchObject({ balance: "999.00", currency: "USD", round: { betId: "bet-1" } });
	});

	it("converts a fractional stake exactly", async () => {
		fetchMock.mockResolvedValueOnce(jsonRes(200, { balance: { amount: 0, currency: "USD" }, round: rgsRound() }));
		await api.placeBet({ stake: "0.10", colour: "blue" });
		expect(bodyOf(0).amount).toBe(100_000);
	});

	it("allows one play request at a time", async () => {
		let release!: (v: unknown) => void;
		fetchMock.mockReturnValueOnce(new Promise(resolve => (release = resolve)));

		const first = api.placeBet({ stake: "1.00", colour: "red" });
		await expect(api.placeBet({ stake: "1.00", colour: "red" })).rejects.toMatchObject({ code: "request_in_flight" });

		release(jsonRes(200, { balance: { amount: 0, currency: "USD" }, round: rgsRound() }));
		await first;
		fetchMock.mockResolvedValueOnce(jsonRes(200, { balance: { amount: 0, currency: "USD" }, round: rgsRound() }));
		await expect(api.placeBet({ stake: "1.00", colour: "red" })).resolves.toBeDefined(); // the flag was released
	});

	it("surfaces the RGS error code when a bet is refused", async () => {
		fetchMock.mockResolvedValueOnce(jsonRes(400, { error: "ERR_IPB", message: "Insufficient balance" }));
		await expect(api.placeBet({ stake: "1.00", colour: "red" })).rejects.toMatchObject({
			status: 400,
			code: "ERR_IPB",
			message: "Insufficient balance"
		});
	});

	it("keeps the session when a bet is refused with ERR_VAL: that code also means a bad amount or an active round", async () => {
		const expired = vi.fn();
		shared.setOnSessionExpired(expired);
		localStorage.setItem(SESSION_KEY, "live");
		fetchMock.mockResolvedValueOnce(jsonRes(400, { error: "ERR_VAL", message: "invalid amount" }));

		await expect(api.placeBet({ stake: "1.00", colour: "red" })).rejects.toMatchObject({ code: "ERR_VAL" });

		expect(expired).not.toHaveBeenCalled();
		expect(localStorage.getItem(SESSION_KEY)).toBe("live");
	});

	it("endRound returns the paid balance", async () => {
		fetchMock.mockResolvedValueOnce(jsonRes(200, { balance: { amount: 1_003_800_000, currency: "USD" } }));

		expect(await api.endRound()).toEqual({ balance: "1003.80", currency: "USD" });
		expect(urlOf(0)).toBe(`${BASE}/wallet/end-round`);
		expect(bodyOf(0)).toEqual({ sessionID: "s1" });
	});

	it("getBalance reads the wallet", async () => {
		fetchMock.mockResolvedValueOnce(jsonRes(200, { balance: { amount: 250_500_000, currency: "EUR" } }));
		expect(await api.getBalance()).toEqual({ balance: "250.50", currency: "EUR" });
	});

	it("reports a network failure as an ApiError", async () => {
		fetchMock.mockRejectedValueOnce(new Error("offline"));
		await expect(api.getBalance()).rejects.toMatchObject({ status: 0, code: "network_error", message: "offline" });
	});

	it("reads the mock's own error shape too", async () => {
		fetchMock.mockResolvedValueOnce(jsonRes(500, { error: { code: "simulated_error", message: "nope" } }));
		await expect(api.getBalance()).rejects.toMatchObject({ status: 500, code: "simulated_error" });
	});
});

describe("dev controls", () => {
	beforeEach(async () => {
		window.history.pushState({}, "", "/?sessionID=s1");
		fetchMock.mockResolvedValueOnce(authenticated());
		await api.initSession();
		fetchMock.mockClear();
	});

	it("forceOutcome posts the colour, and addFunds identifies the wallet by its session", async () => {
		fetchMock.mockResolvedValueOnce(jsonRes(200, { forcedOutcome: { winner: "blue" }, simulation: {} }));
		await api.forceOutcome({ winner: "blue" });
		expect(urlOf(0)).toBe(`${BASE}/api/debug/force-outcome`);
		expect(bodyOf(0)).toEqual({ winner: "blue" });

		fetchMock.mockResolvedValueOnce(jsonRes(200, { balance: "1100.00", currency: "USD" }));
		expect(await api.addFunds("100.00")).toEqual({ balance: "1100.00", currency: "USD" });
		expect(fetchMock.mock.calls[1][1].headers).toMatchObject({ authorization: "Bearer s1" });
		expect(bodyOf(1)).toEqual({ amount: "100.00" });
	});
});

describe("bet replay", () => {
	const params = { game: "g-1", version: "1", mode: "red", event: "7", amount: 2_000_000, currency: "USD" };
	const replayBody = { payoutMultiplier: 3.8, costMultiplier: 1, state: [diceEvent] };

	it("fetches the round by its coordinates without a session, and prices it from the multiplier", async () => {
		fetchMock.mockResolvedValueOnce(jsonRes(200, replayBody));
		const round = await api.getReplay(params);

		expect(urlOf(0)).toBe(`${BASE}/bet/replay/g-1/1/red/7`);
		expect(fetchMock.mock.calls[0][1]).toEqual({ method: "GET" });
		expect(round).toMatchObject({
			colour: "red",
			stake: "2.00",
			payout: "7.60",
			active: false,
			costMultiplier: 1,
			payoutMultiplier: 3.8
		});
		expect(round.dice.winners).toEqual(["red"]);
	});

	it("goes to the rgs_url Stake launched the replay with", async () => {
		window.history.pushState({}, "", "/?replay=true&rgs_url=rgs.example.test");
		fetchMock.mockResolvedValueOnce(jsonRes(200, replayBody));
		await api.getReplay(params);
		expect(urlOf(0)).toBe("https://rgs.example.test/bet/replay/g-1/1/red/7");
	});

	it("rejects a link with a missing coordinate or an unknown mode before asking the server", async () => {
		for (const bad of [{ game: "" }, { version: "" }, { event: "" }, { mode: "gold" }, { mode: "" }]) {
			await expect(api.getReplay({ ...params, ...bad })).rejects.toMatchObject({ code: "bad_replay" });
		}
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("surfaces an unknown event (a bodyless 404) and an event with no state as errors", async () => {
		fetchMock.mockResolvedValueOnce({ ok: false, status: 404, statusText: "Not Found", json: () => Promise.reject() });
		await expect(api.getReplay(params)).rejects.toMatchObject({ status: 404 });

		fetchMock.mockResolvedValueOnce(jsonRes(200, { payoutMultiplier: 0, costMultiplier: 1 }));
		await expect(api.getReplay(params)).rejects.toMatchObject({ code: "bad_round" });
	});
});
