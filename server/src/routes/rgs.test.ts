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

const { base, call, newSession: mintSession } = startTestServer(3041);

const rgs = (path: string, body: unknown) => call("POST", path, { body });
/** A session that has authenticated, as every game does first: the RGS refuses other calls before that. */
const newSession = async () => {
	const session = await mintSession();
	await rgs("/wallet/authenticate", { sessionID: session.sessionToken });
	return session;
};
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
		assert.equal("round" in json, false); // only present while a round is unfinished
		assert.equal(json.config.gameModes.length, 4);
		assert.equal(json.config.jurisdiction.disabledSpacebar, false);
	});

	test("an unknown session is ERR_VAL", async () => {
		const { status, json } = await rgs("/wallet/balance", { sessionID: "nope" });
		assert.equal(status, 400);
		assert.equal(json.error, "ERR_VAL");
	});

	test("every call before authenticate is ERR_VAL", async () => {
		const { sessionToken } = await mintSession();
		for (const [path, body] of [
			["/wallet/balance", {}],
			["/wallet/play", { mode: "red", amount: 1_000_000 }],
			["/wallet/end-round", {}]
		] as const) {
			const { status, json } = await rgs(path, { sessionID: sessionToken, ...body });
			assert.deepEqual([status, json.error], [400, "ERR_VAL"], path);
		}
	});

	test("play can be told to fail like the real RGS: limits, slow down, bets paused", async () => {
		const { sessionToken: id } = await newSession();
		const arm = (playError: string | null) => call("POST", "/api/debug/simulate", { body: { playError } });
		await arm("ERR_GLE");
		assert.deepEqual([(await play(id, "red")).status, (await play(id, "red")).json.error], [400, "ERR_GLE"]);
		await arm("ERR_ACT");
		assert.deepEqual([(await play(id, "red")).status, (await play(id, "red")).json.error], [429, "ERR_ACT"]);
		await arm("PAUSED");
		const paused = await fetch(`${base}/wallet/play`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ sessionID: id, mode: "red", amount: 1_000_000 })
		});
		assert.equal(paused.status, 423);
		assert.equal((await rgs("/wallet/balance", { sessionID: id })).status, 200); // balance still works
		await arm(null);
		assert.equal((await play(id, "red")).status, 200);
		assert.equal((await call("POST", "/api/debug/simulate", { body: { playError: "nope" } })).status, 400);
	});

	test("play validates mode, amount, limits and balance", async () => {
		const { sessionToken: id } = await newSession();
		assert.equal((await play(id, "pink")).json.error, "ERR_VAL");
		assert.equal((await play(id, "red", 1_000_001)).json.error, "ERR_VAL");
		assert.equal((await play(id, "red", 0)).json.error, "ERR_VAL");
		assert.equal((await play(id, "red", 1_000_000_000)).json.error, "ERR_VAL"); // outside the bet levels
		assert.equal((await play(id, "red", 10_000)).json.error, "ERR_VAL");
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

	describe("a forced bonus", () => {
		/** 0 red plain, 1 red wins a 20, 2 green wins the bullseye, 3 red wins the max win, 4 green plain. */
		beforeEach(() => {
			const dir = mkdtempSync(join(tmpdir(), "rgs-"));
			writeBooks(dir, [
				{ winners: ["red"] },
				{ winners: ["red"], bonus: "twenty" },
				{ winners: ["green"], bonus: "bullseye" },
				{ winners: ["red"], bonus: "max" },
				{ winners: ["green"] }
			]);
			config.dataDir = dir;
			clearBooks();
		});

		/** Plays `colour` `times` times under `forced` and returns the `diceRound` of each dealt round. */
		const dealt = async (forced: { winner?: string; bonus?: string }, colour: string, times = 6) => {
			const { sessionToken: id } = await newSession();
			setForcedOutcome(forced);
			const rounds = [];
			for (let i = 0; i < times; i++) {
				const { json } = await play(id, colour);
				rounds.push(json.round.state[0]);
				await rgs("/wallet/end-round", { sessionID: id });
			}
			return rounds;
		};

		test("on its own it is the bettor's: their colour wins it, however rare the book", async () => {
			for (const round of await dealt({ bonus: "twenty" }, "red")) {
				assert.deepEqual([round.bonus, round.winners], ["twenty", ["red"]]);
			}
			for (const round of await dealt({ bonus: "max" }, "red")) assert.equal(round.bonus, "max");
		});

		test("with a winner it is that colour's, even when the bettor backed another", async () => {
			for (const round of await dealt({ winner: "green", bonus: "bullseye" }, "red")) {
				assert.deepEqual([round.bonus, round.winners], ["bullseye", ["green"]]);
			}
		});

		test("a winner alone still means a lone win for that colour, plain or not", async () => {
			const seen = new Set((await dealt({ winner: "red" }, "red", 40)).map(r => r.bonus));
			assert.deepEqual([...seen].sort(), ["max", "twenty", null].sort());
		});

		test("a bonus nothing fits is refused without taking the stake", async () => {
			const { sessionToken: id } = await newSession();
			setForcedOutcome({ bonus: "bullseye" }); // only green ever wins it, so a red bettor cannot
			const before = (await rgs("/wallet/balance", { sessionID: id })).json.balance.amount;

			const { status, json } = await play(id, "red");

			assert.equal(status, 500);
			assert.equal(json.error, "ERR_GEN");
			assert.match(json.message, /No red book fits the forced outcome/);
			assert.equal((await rgs("/wallet/balance", { sessionID: id })).json.balance.amount, before);
		});
	});

	test("bet replay returns a book by its simulation id, with no session", async () => {
		useBooks([1, 1, 1]);
		const win = await call("GET", "/bet/replay/any-game/1/red/0");
		assert.equal(win.status, 200);
		assert.equal(win.json.payoutMultiplier, 3.8);
		assert.equal(win.json.costMultiplier, 1);
		assert.deepEqual(win.json.state, [{ index: 0, type: "diceRound", winners: ["red"], bonus: null }]);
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
		const before = (await rgs("/wallet/balance", { sessionID: id })).json.balance.amount;
		const { status, json } = await play(id, "red");
		assert.equal(status, 500);
		assert.equal(json.error, "ERR_GEN");
		assert.equal((await rgs("/wallet/balance", { sessionID: id })).json.balance.amount, before); // no stake lost
	});
});
