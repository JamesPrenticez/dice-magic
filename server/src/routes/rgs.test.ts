import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";

import { payoutMultiplier } from "./rgs.ts";
import { setForcedOutcome } from "../debug-state.ts";
import { startTestServer } from "../test-client.ts";

import "./operator.ts";
import "./session.ts";
import "./debug.ts";

const { call, newSession } = startTestServer(3041);

const rgs = (path: string, body: unknown) => call("POST", path, { body });
const play = (sessionID: string, mode: string, amount: number | string = 1_000_000) =>
	rgs("/wallet/play", { sessionID, mode, amount });

beforeEach(() => setForcedOutcome({}));

describe("payoutMultiplier", () => {
	test("pays 3.80x alone, splits on a tie, refunds when everyone is out, else 0", () => {
		assert.equal(payoutMultiplier("red", ["red"]), 380);
		assert.equal(payoutMultiplier("red", ["red", "blue"]), 190);
		assert.equal(payoutMultiplier("red", []), 100);
		assert.equal(payoutMultiplier("red", ["blue"]), 0);
	});
});

describe("wallet endpoints", () => {
	test("authenticate returns integer micro-unit balance, bet config and no round", async () => {
		const { sessionToken } = await newSession();
		const { status, json } = await rgs("/wallet/authenticate", { sessionID: sessionToken });
		assert.equal(status, 200);
		assert.deepEqual(json.balance, { amount: 1_000_000_000, currency: "USD" });
		assert.equal(json.config.stepBet, 10_000);
		assert.ok(json.config.betLevels.includes(1_000_000));
		assert.equal(json.round, null);
	});

	test("an unknown session is ERR_IS", async () => {
		const { status, json } = await rgs("/wallet/balance", { sessionID: "nope" });
		assert.equal(status, 400);
		assert.equal(json.error, "ERR_IS");
	});

	test("play validates mode, amount, limits and balance", async () => {
		const { sessionToken: id } = await newSession();
		assert.equal((await play(id, "pink")).json.error, "ERR_VAL");
		assert.equal((await play(id, "red", 1_000_001)).json.error, "ERR_VAL");
		assert.equal((await play(id, "red", 0)).json.error, "ERR_VAL");
		assert.equal((await play(id, "red", 1_000_000_000)).json.error, "ERR_GLE");
		assert.equal((await play(id, "red", 10_000)).json.error, "ERR_GLE");
		const broke = await newSession();
		await call("POST", "/api/debug/reset-balance", { body: { balance: "0.50" } });
		assert.equal((await play(broke.sessionToken, "red")).json.error, "ERR_IPB");
	});

	test("a paying round debits at play and pays once at end-round; a losing one closes itself", async () => {
		const { sessionToken: id } = await newSession();
		setForcedOutcome({ winner: "red" });
		const won = await play(id, "red"); // amount may also be a numeric string
		assert.equal(won.status, 200);
		assert.equal(won.json.balance.amount, 999_000_000);
		assert.equal(won.json.round.payoutMultiplier, 3.8);
		assert.equal(won.json.round.active, true);
		assert.equal(won.json.round.state.at(-1).type, "finalWin");
		assert.equal((await play(id, "red")).json.error, "ERR_VAL"); // still in progress

		const authed = await rgs("/wallet/authenticate", { sessionID: id });
		assert.equal(authed.json.round.betID, won.json.round.betID); // a reload resumes it

		const end = await rgs("/wallet/end-round", { sessionID: id });
		assert.equal(end.json.balance.amount, 1_002_800_000);
		assert.equal((await rgs("/wallet/end-round", { sessionID: id })).json.error, "ERR_VAL"); // no double pay

		const lost = await play(id, "blue");
		assert.equal(lost.json.round.payoutMultiplier, 0);
		assert.equal(lost.json.round.active, false);
		assert.equal((await rgs("/wallet/balance", { sessionID: id })).json.balance.amount, 1_001_800_000);
	});

	test("bet/event stores progress on the active round", async () => {
		const { sessionToken: id } = await newSession();
		setForcedOutcome({ winner: "green" });
		await play(id, "green");
		assert.deepEqual((await rgs("/bet/event", { sessionID: id, event: "rolling" })).json, { event: "rolling" });
		const authed = await rgs("/wallet/authenticate", { sessionID: id });
		assert.equal(authed.json.round.event, "rolling");
	});
});
