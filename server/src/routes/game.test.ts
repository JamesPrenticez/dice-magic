// Run: pnpm test:server  (node --test, no framework)
//
// HTTP-level integration tests for the session + game endpoints.

import assert from "node:assert/strict";
import { test } from "node:test";

import { completeBody, startBody, startTestServer } from "../test-client.ts";

import "../routes/operator.ts";
import "../routes/session.ts";
import "../routes/game.ts";
import "../routes/debug.ts";

const { call, newSession } = startTestServer(3001);

const forceOutcome = (body: Record<string, string>) => call("POST", "/api/debug/force-outcome", { body });

test("start debits the stake, complete credits the payout, and both surface in round detail + history", async () => {
	const session = await newSession();
	await forceOutcome({ multiplier: "2.00" }); // a deterministic happy path

	const start = await call("POST", "/api/game/play", { token: session.sessionToken, body: startBody("10.00") });
	assert.equal(start.status, 200);
	const { message, roundId } = start.json;
	assert.equal(message.roundId, roundId);
	assert.equal(message.stake, "10.00");
	assert.equal(message.outcome.multiplier, "2.00");
	assert.deepEqual(message.payout, { total: "20.00", wagered: "10.00", net: "10.00" });
	assert.equal(message.metadata.balance, "0"); // not authoritative (§14)

	const afterStart = await call("GET", "/api/game/balance", { token: session.sessionToken });
	assert.equal(afterStart.json.balance, "990.00");

	const complete = await call("POST", "/api/game/play", { token: session.sessionToken, body: completeBody(roundId) });
	assert.equal(complete.status, 200);
	assert.equal(complete.json.message.payout.total, "20.00");

	const afterComplete = await call("GET", "/api/game/balance", { token: session.sessionToken });
	assert.equal(afterComplete.json.balance, "1010.00");

	const detail = await call("GET", `/api/game/round/${roundId}`, { token: session.sessionToken });
	assert.equal(detail.status, 200);
	assert.equal(detail.json.status, "completed");
	assert.deepEqual(detail.json.outcome, message.outcome);
	assert.equal(detail.json.stake, "10.00");

	const history = await call("GET", "/api/game/history", { token: session.sessionToken });
	assert.ok(history.json.rounds.some((r: { roundId: string }) => r.roundId === roundId));

	await forceOutcome({}); // clear the pin for the rest of the file
});

test("a round paying less than the stake reports a negative net", async () => {
	const session = await newSession();
	await forceOutcome({ multiplier: "0.00" });
	const start = await call("POST", "/api/game/play", { token: session.sessionToken, body: startBody("1.00") });
	assert.deepEqual(start.json.message.payout, { total: "0.00", wagered: "1.00", net: "-1.00" });
	await forceOutcome({});
});

test("round_already_started — starting a second round before completing the first", async () => {
	const session = await newSession();
	await call("POST", "/api/game/play", { token: session.sessionToken, body: startBody("1.00") });
	const second = await call("POST", "/api/game/play", { token: session.sessionToken, body: startBody("1.00") });
	assert.equal(second.status, 409);
	assert.equal(second.json.error.code, "round_already_started");
});

test("round_already_completed — completing a round twice", async () => {
	const session = await newSession();
	const { json } = await call("POST", "/api/game/play", { token: session.sessionToken, body: startBody("1.00") });
	const first = await call("POST", "/api/game/play", { token: session.sessionToken, body: completeBody(json.roundId) });
	assert.equal(first.status, 200);
	const second = await call("POST", "/api/game/play", {
		token: session.sessionToken,
		body: completeBody(json.roundId)
	});
	assert.equal(second.status, 409);
	assert.equal(second.json.error.code, "round_already_completed");
});

test("round_not_found — unknown id and another session's round", async () => {
	const a = await newSession();
	const b = await newSession();
	const bogus = await call("POST", "/api/game/play", { token: a.sessionToken, body: completeBody("nope") });
	assert.equal(bogus.status, 404);
	assert.equal(bogus.json.error.code, "round_not_found");

	const { json } = await call("POST", "/api/game/play", { token: a.sessionToken, body: startBody("1.00") });
	const foreignComplete = await call("POST", "/api/game/play", {
		token: b.sessionToken,
		body: completeBody(json.roundId)
	});
	assert.equal(foreignComplete.status, 404);
	assert.equal(foreignComplete.json.error.code, "round_not_found");
	const foreignDetail = await call("GET", `/api/game/round/${json.roundId}`, { token: b.sessionToken });
	assert.equal(foreignDetail.status, 404);
});

test("insufficient_balance — stake exceeds available balance", async () => {
	const session = await newSession();
	await call("POST", "/api/debug/reset-balance", { body: { balance: "1.00" } });
	const res = await call("POST", "/api/game/play", { token: session.sessionToken, body: startBody("50.00") });
	assert.equal(res.status, 400);
	assert.equal(res.json.error.code, "insufficient_balance");
	await call("POST", "/api/debug/reset-balance", { body: {} }); // back to the default for later tests
});

test("invalid_bet — bad stake and stake limits", async () => {
	const session = await newSession();
	for (const stake of ["", "abc", "5.999", "-5.00", "0.05", "999.00", 5, null, undefined]) {
		const res = await call("POST", "/api/game/play", { token: session.sessionToken, body: startBody(stake) });
		assert.equal(res.status, 400, JSON.stringify(stake));
		assert.equal(res.json.error.code, "invalid_bet", JSON.stringify(stake));
	}
});

test("invalid_message — message must contain exactly one of start|complete", async () => {
	const session = await newSession();
	const neither = await call("POST", "/api/game/play", { token: session.sessionToken, body: { message: {} } });
	assert.equal(neither.status, 400);
	assert.equal(neither.json.error.code, "invalid_message");

	const both = await call("POST", "/api/game/play", {
		token: session.sessionToken,
		body: { message: { start: { stake: "1.00" }, complete: { roundId: "x" } } }
	});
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

test("current reflects an open round (stake only, no outcome), then clears after complete", async () => {
	const session = await newSession();
	const idle = await call("POST", "/api/game/current", { token: session.sessionToken });
	assert.equal(idle.json.active, false);

	const { json: start } = await call("POST", "/api/game/play", {
		token: session.sessionToken,
		body: startBody("5.00")
	});
	const open = await call("POST", "/api/game/current", { token: session.sessionToken });
	assert.equal(open.json.active, true);
	assert.equal(open.json.roundId, start.roundId);
	assert.equal(open.json.stake, "5.00");
	assert.equal(open.json.outcome, undefined); // withheld per §30 — fetch via getRound() instead

	await call("POST", "/api/game/play", { token: session.sessionToken, body: completeBody(start.roundId) });
	const done = await call("POST", "/api/game/current", { token: session.sessionToken });
	assert.equal(done.json.active, false);
});
