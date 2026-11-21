import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, test } from "node:test";

import { clearBooks } from "../books.ts";
import { config } from "../config.ts";
import { setForcedOutcome } from "../debug-state.ts";
import { writeBooks } from "../test-books.ts";
import { startTestServer } from "../test-client.ts";

import "./operator.ts";
import "./session.ts";
import "./debug.ts";
import "./rgs.ts";

const { base, call, newSession } = startTestServer(3041);

const rgs = (path: string, body: unknown) => call("POST", path, { body });
const play = (sessionID: string, mode: string, amount: number | string = 1_000_000) =>
	rgs("/wallet/play", { sessionID, mode, amount });

/** Books: 0 = red wins alone, 1 = everyone eliminated, 2 = red and green tie. `weights` choose what gets picked. */
const useBooks = (weights: number[]) => {
	const dir = mkdtempSync(join(tmpdir(), "rgs-"));
	writeBooks(dir, [{ winners: ["red"] }, { winners: [] }, { winners: ["red", "green"] }], weights);
	config.dataDir = dir;
	clearBooks();
};

beforeEach(() => {
	setForcedOutcome({});
	useBooks([1, 1, 1]);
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
		useBooks([1, 0, 0]);
		const won = await play(id, "red"); // amount may also be a numeric string
		assert.equal(won.status, 200);
		assert.equal(won.json.balance.amount, 999_000_000);
		assert.equal(won.json.round.payoutMultiplier, 3.8);
		assert.equal(won.json.round.active, true);
		assert.equal(won.json.round.state[0].type, "diceRound");
		assert.equal((await play(id, "red")).json.error, "ERR_VAL"); // still in progress

		const authed = await rgs("/wallet/authenticate", { sessionID: id });
		assert.equal(authed.json.round.betID, won.json.round.betID); // a reload resumes it

		const end = await rgs("/wallet/end-round", { sessionID: id });
		assert.equal(end.json.balance.amount, 1_002_800_000);
		assert.equal((await rgs("/wallet/end-round", { sessionID: id })).json.error, "ERR_VAL"); // no double pay

		const lost = await play(id, "blue"); // book 0 again: red won alone
		assert.equal(lost.json.round.payoutMultiplier, 0);
		assert.equal(lost.json.round.active, false);
		assert.equal((await rgs("/wallet/balance", { sessionID: id })).json.balance.amount, 1_001_800_000);
	});

	test("bet/event stores progress on the active round", async () => {
		const { sessionToken: id } = await newSession();
		useBooks([0, 0, 1]);
		await play(id, "green");
		assert.deepEqual((await rgs("/bet/event", { sessionID: id, event: "rolling" })).json, { event: "rolling" });
		const authed = await rgs("/wallet/authenticate", { sessionID: id });
		assert.equal(authed.json.round.event, "rolling");
	});

	test("a tie splits the win and a refund returns the stake", async () => {
		const { sessionToken: id } = await newSession();
		useBooks([0, 0, 1]);
		assert.equal((await play(id, "red")).json.round.payoutMultiplier, 1.9);
		assert.equal((await rgs("/wallet/end-round", { sessionID: id })).json.balance.amount, 1_000_900_000);
		useBooks([0, 1, 0]);
		assert.equal((await play(id, "blue")).json.round.payoutMultiplier, 1);
		assert.equal((await rgs("/wallet/end-round", { sessionID: id })).json.balance.amount, 1_000_900_000);
	});

	test("the debug forced winner only picks books that colour wins alone", async () => {
		const { sessionToken: id } = await newSession();
		setForcedOutcome({ winner: "red" });
		for (let i = 0; i < 5; i++) {
			const { json } = await play(id, "red");
			assert.equal(json.round.payoutMultiplier, 3.8);
			await rgs("/wallet/end-round", { sessionID: id });
		}
	});

	test("bet replay returns a book by its simulation id, with no session", async () => {
		useBooks([1, 1, 1]);
		const win = await call("GET", "/bet/replay/any-game/1/red/0");
		assert.equal(win.status, 200);
		assert.equal(win.json.payoutMultiplier, 3.8);
		assert.equal(win.json.costMultiplier, 1);
		assert.deepEqual(win.json.state, [{ index: 0, type: "diceRound", winners: ["red"] }]);
		assert.equal((await call("GET", "/bet/replay/any-game/1/green/0")).json.payoutMultiplier, 0);
		assert.equal((await call("GET", "/bet/replay/any-game/1/blue/1")).json.payoutMultiplier, 1);
	});

	test("bet replay of an unknown mode or event is a plain 404 with no body", async () => {
		for (const path of ["/bet/replay/g/1/red/99", "/bet/replay/g/1/red/abc", "/bet/replay/g/1/gold/0"]) {
			const res = await fetch(`${base}${path}`);
			assert.equal(res.status, 404, path);
			assert.equal(await res.text(), "", path);
		}
	});

	test("missing math files are ERR_GEN, not a crash", async () => {
		const { sessionToken: id } = await newSession();
		config.dataDir = join(tmpdir(), "no-such-math-dir");
		clearBooks();
		const { status, json } = await play(id, "red");
		assert.equal(status, 500);
		assert.equal(json.error, "ERR_GEN");
	});
});
