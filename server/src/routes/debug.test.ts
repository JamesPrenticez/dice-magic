// Run: pnpm test:server  (node --test, no framework)
//
// HTTP-level tests for the /api/debug/* development controls.

import assert from "node:assert/strict";
import { test } from "node:test";

import { startTestServer } from "../test-client.ts";

import "../routes/operator.ts";
import "../routes/session.ts";
import "../routes/rgs.ts";
import "../routes/debug.ts";

const { base, call, newSession } = startTestServer(3011);

// The RGS refuses a session that has not authenticated, so authenticate first (it returns the balance too).
const balance = async (sessionID: string) =>
	(await call("POST", "/wallet/authenticate", { body: { sessionID } })).json.balance.amount;

test("force-outcome pins the winning colour, and {} clears it", async () => {
	const forced = await call("POST", "/api/debug/force-outcome", { body: { winner: "green" } });
	assert.equal(forced.status, 200);
	assert.deepEqual(forced.json.forcedOutcome, { winner: "green" });

	const cleared = await call("POST", "/api/debug/force-outcome", { body: {} });
	assert.deepEqual(cleared.json.forcedOutcome, {});
});

test("force-outcome pins a bonus on its own or with a winner, and replaces the last pin", async () => {
	const bonus = await call("POST", "/api/debug/force-outcome", { body: { bonus: "max" } });
	assert.deepEqual(bonus.json.forcedOutcome, { bonus: "max" });

	const both = await call("POST", "/api/debug/force-outcome", { body: { winner: "blue", bonus: "twenty" } });
	assert.deepEqual(both.json.forcedOutcome, { winner: "blue", bonus: "twenty" });

	const winnerOnly = await call("POST", "/api/debug/force-outcome", { body: { winner: "red" } });
	assert.deepEqual(winnerOnly.json.forcedOutcome, { winner: "red" }); // the bonus is gone, not kept
	await call("POST", "/api/debug/force-outcome", { body: {} });
});

test("force-outcome rejects a bonus that isn't one of the three, including a plain win", async () => {
	for (const bonus of ["base", "jackpot", 5]) {
		const bad = await call("POST", "/api/debug/force-outcome", { body: { bonus } });
		assert.equal(bad.status, 400, String(bonus));
		assert.equal(bad.json.error.code, "invalid_debug_request");
	}
});

test("force-outcome rejects a colour that isn't one of the dice", async () => {
	const bad = await call("POST", "/api/debug/force-outcome", { body: { winner: "pink" } });
	assert.equal(bad.status, 400);
	assert.equal(bad.json.error.code, "invalid_debug_request");
});

test("reset-balance restores the starting balance, or a supplied one", async () => {
	const { sessionToken: token } = await newSession();
	await call("POST", "/api/debug/reset-balance");
	assert.equal(await balance(token), 1_000_000_000);

	await call("POST", "/api/debug/reset-balance", { body: { balance: "250.00" } });
	assert.equal(await balance(token), 250_000_000);

	const bad = await call("POST", "/api/debug/reset-balance", { body: { balance: "-5" } });
	assert.equal(bad.status, 400);

	await call("POST", "/api/debug/reset-balance");
});

test("add-funds credits the caller's own wallet and leaves other players alone", async () => {
	const me = await newSession();
	const other = await newSession();

	const added = await call("POST", "/api/debug/add-funds", { token: me.sessionToken, body: { amount: "250.50" } });
	assert.equal(added.status, 200);
	assert.equal(added.json.balance, "1250.50");
	assert.equal(await balance(me.sessionToken), 1_250_500_000);
	assert.equal(await balance(other.sessionToken), 1_000_000_000);

	// Funds stack.
	const again = await call("POST", "/api/debug/add-funds", { token: me.sessionToken, body: { amount: "0.50" } });
	assert.equal(again.json.balance, "1251.00");
	await call("POST", "/api/debug/reset-balance");
});

test("add-funds needs a session and a sane positive amount", async () => {
	const { sessionToken: token } = await newSession();
	const noSession = await call("POST", "/api/debug/add-funds", { body: { amount: "10.00" } });
	assert.equal(noSession.status, 401);

	for (const amount of ["", "abc", "-5.00", "0", "0.00", "1.999", 10, null, "10000001.00"]) {
		const bad = await call("POST", "/api/debug/add-funds", { token, body: { amount } });
		assert.equal(bad.status, 400, JSON.stringify(amount));
		assert.equal(bad.json.error.code, "invalid_debug_request", JSON.stringify(amount));
	}
	assert.equal(await balance(token), 1_000_000_000);
});

test("simulate injects latency, then can be turned back off", async () => {
	const { sessionToken: token } = await newSession();
	const armed = await call("POST", "/api/debug/simulate", { body: { latencyMs: 120 } });
	assert.equal(armed.json.simulation.latencyMs, 120);

	const t0 = Date.now();
	await balance(token);
	assert.ok(Date.now() - t0 >= 100, "request should have been delayed");

	await call("POST", "/api/debug/simulate", { body: { latencyMs: 0 } });
	const t1 = Date.now();
	await balance(token);
	assert.ok(Date.now() - t1 < 100, "delay should be gone");
});

test("simulate errorRate 1 fails other routes but not the debug routes themselves", async () => {
	const { sessionToken: token } = await newSession();
	await call("POST", "/api/debug/simulate", { body: { errorRate: 1 } });

	const failed = await call("POST", "/wallet/balance", { body: { sessionID: token } });
	assert.equal(failed.status, 500);
	assert.equal(failed.json.error.code, "simulated_error");

	// The escape hatch: /api/debug/* is exempt, so this still works.
	assert.equal((await call("POST", "/api/debug/simulate", { body: { errorRate: 0 } })).status, 200);
	assert.equal(await balance(token), 1_000_000_000);

	assert.equal((await call("POST", "/api/debug/simulate", { body: { errorRate: 2 } })).status, 400);
});

test("reset-session kills every token", async () => {
	const { sessionToken: token } = await newSession();
	assert.equal(await balance(token), 1_000_000_000);

	assert.equal((await call("POST", "/api/debug/reset-session")).status, 200);

	const dead = await call("POST", "/wallet/balance", { body: { sessionID: token } });
	assert.equal(dead.status, 400);
	assert.equal(dead.json.error, "ERR_VAL");
});

test("a browser on another origin can reach the API: the preflight is answered and responses allow it", async () => {
	const preflight = await fetch(`${base}/wallet/play`, {
		method: "OPTIONS",
		headers: { origin: "http://localhost:4200", "access-control-request-method": "POST" }
	});
	assert.equal(preflight.status, 204);
	assert.equal(preflight.headers.get("access-control-allow-origin"), "*");
	assert.match(preflight.headers.get("access-control-allow-methods") ?? "", /POST/);
	assert.match(preflight.headers.get("access-control-allow-headers") ?? "", /content-type/);

	const res = await fetch(`${base}/api/debug/state`);
	assert.equal(res.status, 200);
	assert.equal(res.headers.get("access-control-allow-origin"), "*");
});
