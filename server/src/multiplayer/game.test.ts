// Run: pnpm test:server  (node --test, no framework)
//
// HTTP-level integration tests for the session + game endpoints. They share the process-wide round loop, so it gets a
// betting window long enough that no test races the clock; phase transitions and settlement are covered in
// roundLoop.test.ts with mock timers.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { roundLoop, TIMING } from "./roundLoop.ts";
import { startBody } from "./testBody.ts";
import { useFixtureOdds } from "../test-books.ts";
import { startTestServer } from "../test-client.ts";

import "../routes/operator.ts";
import "../routes/session.ts";
import "./game.ts";
import "../routes/debug.ts";

const { call, newSession } = startTestServer(3001);

before(() => {
	useFixtureOdds();
	TIMING.betting = 120_000;
	roundLoop.start();
});
after(() => roundLoop.stop());

const play = (token: string, body: unknown) => call("POST", "/api/game/play", { token, body });

test("placing a bet debits the stake and shows up on the current round", async () => {
	const session = await newSession();
	const placed = await play(session.sessionToken, startBody("10.00", "blue"));
	assert.equal(placed.status, 200);
	const { message, roundId } = placed.json;
	assert.equal(message.roundId, roundId);
	assert.equal(message.bet.colour, "blue");
	assert.equal(message.bet.stake, "10.00");
	assert.equal(message.bet.status, "open");
	assert.equal(message.bet.potentialPayout, "38.00"); // the server's figure — the client holds no odds
	assert.equal(message.metadata.balance, "0"); // not authoritative (§14)

	assert.equal((await call("GET", "/api/game/balance", { token: session.sessionToken })).json.balance, "990.00");

	const current = await call("POST", "/api/game/current", { token: session.sessionToken });
	assert.equal(current.json.round.roundId, roundId);
	assert.equal(current.json.round.phase, "betting");
	assert.equal(current.json.bet.colour, "blue");
	assert.equal(current.json.balance, "990.00");
});

test("the current round reveals nothing about the outcome while betting is open", async () => {
	const session = await newSession();
	const { round } = (await call("POST", "/api/game/current", { token: session.sessionToken })).json;
	assert.match(round.serverSeedHash, /^[0-9a-f]{64}$/);
	for (const key of ["order", "outcome", "playback", "serverSeed", "winners"]) {
		assert.equal(key in round, false, `${key} leaked`);
	}
});

test("changing colour replaces the bet — still one bet, only the latest stake held", async () => {
	const session = await newSession();
	await play(session.sessionToken, startBody("10.00", "red"));
	const swapped = await play(session.sessionToken, startBody("4.00", "purple"));
	assert.equal(swapped.json.message.bet.colour, "purple");
	assert.equal((await call("GET", "/api/game/balance", { token: session.sessionToken })).json.balance, "996.00");
	const current = (await call("POST", "/api/game/current", { token: session.sessionToken })).json;
	assert.deepEqual([current.bet.colour, current.bet.stake], ["purple", "4.00"]);
});

test("round detail serves the current round by id, and 404s an unknown one", async () => {
	const session = await newSession();
	const { round } = (await call("POST", "/api/game/current", { token: session.sessionToken })).json;
	const detail = await call("GET", `/api/game/round/${round.roundId}`, { token: session.sessionToken });
	assert.equal(detail.status, 200);
	assert.equal(detail.json.roundId, round.roundId);

	const missing = await call("GET", "/api/game/round/nope", { token: session.sessionToken });
	assert.equal(missing.status, 404);
	assert.equal(missing.json.error.code, "round_not_found");
});

test("history starts empty", async () => {
	const session = await newSession();
	const history = await call("GET", "/api/game/history", { token: session.sessionToken });
	assert.deepEqual(history.json, { bets: [] });
});

test("insufficient_balance — stake exceeds available balance", async () => {
	const session = await newSession();
	await call("POST", "/api/debug/reset-balance", { body: { balance: "1.00" } });
	const res = await play(session.sessionToken, startBody("50.00"));
	assert.equal(res.status, 400);
	assert.equal(res.json.error.code, "insufficient_balance");
	await call("POST", "/api/debug/reset-balance", { body: {} }); // back to the default for later tests
});

test("invalid_bet — bad stake and stake limits", async () => {
	const session = await newSession();
	for (const stake of ["", "abc", "5.999", "-5.00", "0.05", "999.00", 5, null, undefined]) {
		const res = await play(session.sessionToken, startBody(stake));
		assert.equal(res.status, 400, JSON.stringify(stake));
		assert.equal(res.json.error.code, "invalid_bet", JSON.stringify(stake));
	}
});

test("invalid_colour — only the four dice can be backed", async () => {
	const session = await newSession();
	for (const colour of ["pink", "", "RED", null, 3]) {
		const res = await play(session.sessionToken, startBody("1.00", colour));
		assert.equal(res.status, 400, JSON.stringify(colour));
		assert.equal(res.json.error.code, "invalid_colour", JSON.stringify(colour));
	}
	const missing = await play(session.sessionToken, { message: { start: { stake: "1.00" } } });
	assert.equal(missing.json.error.code, "invalid_colour");
	assert.equal((await call("GET", "/api/game/balance", { token: session.sessionToken })).json.balance, "1000.00");
});

test("invalid_message — the message must be exactly one start", async () => {
	const session = await newSession();
	for (const body of [{ message: {} }, {}, { message: { complete: { roundId: "x" } } }]) {
		const res = await play(session.sessionToken, body);
		assert.equal(res.status, 400, JSON.stringify(body));
		assert.equal(res.json.error.code, "invalid_message");
	}
	const both = await play(session.sessionToken, { message: { start: { stake: "1.00", colour: "red" }, extra: {} } });
	assert.equal(both.status, 400);
	assert.equal(both.json.error.code, "invalid_message");
});

test("invalid_session — 401 without a valid bearer token", async () => {
	const routes: [string, string][] = [
		["GET", "/api/game/balance"],
		["POST", "/api/game/current"],
		["POST", "/api/game/play"],
		["GET", "/api/game/round/whatever"],
		["GET", "/api/game/history"],
		["POST", "/api/game/verify"],
		["POST", "/api/session/refresh"]
	];
	for (const [method, path] of routes) {
		const res = await call(method, path);
		assert.equal(res.status, 401, `${method} ${path}`);
		assert.equal(res.json.error.code, "invalid_session", `${method} ${path}`);
	}
});

test("session/refresh rotates the token — old token dies, new token works", async () => {
	const session = await newSession();
	const refreshed = await call("POST", "/api/session/refresh", { token: session.sessionToken });
	assert.equal(refreshed.status, 200);
	const newToken = refreshed.json.sessionToken;
	assert.notEqual(newToken, session.sessionToken);

	assert.equal((await call("GET", "/api/game/balance", { token: session.sessionToken })).status, 401);
	assert.equal((await call("GET", "/api/game/balance", { token: newToken })).status, 200);
	assert.equal((await call("POST", "/api/session/refresh", { token: session.sessionToken })).status, 401);
});
