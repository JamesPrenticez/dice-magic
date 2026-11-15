// Run: pnpm test:server  (node --test, no framework)
//
// HTTP-level tests for the /api/debug/* development controls.

import assert from "node:assert/strict";
import { test } from "node:test";

import { startBody, startTestServer } from "../test-client.ts";

import "../routes/operator.ts";
import "../routes/session.ts";
import "../routes/game.ts";
import "../routes/debug.ts";

const { base, call, newSession } = startTestServer(3011);

test("force-outcome pins the next rounds to a multiplier, and {} clears it", async () => {
	const { sessionToken: token } = await newSession();

	const forced = await call("POST", "/api/debug/force-outcome", { body: { multiplier: "10.00" } });
	assert.equal(forced.status, 200);
	assert.deepEqual(forced.json.forcedOutcome, { multiplier: "10.00" });

	const start = await call("POST", "/api/game/play", { token, body: startBody("1.00") });
	assert.deepEqual(start.json.message.outcome, { multiplier: "10.00" });
	assert.equal(start.json.message.payout.total, "10.00");

	const cleared = await call("POST", "/api/debug/force-outcome", { body: {} });
	assert.deepEqual(cleared.json.forcedOutcome, {});
});

test("force-outcome rejects a multiplier that isn't in the table", async () => {
	const bad = await call("POST", "/api/debug/force-outcome", { body: { multiplier: "7.77" } });
	assert.equal(bad.status, 400);
	assert.equal(bad.json.error.code, "invalid_debug_request");
});

test("reset-balance restores the starting balance, or a supplied one", async () => {
	const { sessionToken: token } = await newSession();
	await call("POST", "/api/game/play", { token, body: startBody("100.00") });
	assert.equal((await call("GET", "/api/game/balance", { token })).json.balance, "900.00");

	await call("POST", "/api/debug/reset-balance");
	assert.equal((await call("GET", "/api/game/balance", { token })).json.balance, "1000.00");

	await call("POST", "/api/debug/reset-balance", { body: { balance: "250.00" } });
	assert.equal((await call("GET", "/api/game/balance", { token })).json.balance, "250.00");

	const bad = await call("POST", "/api/debug/reset-balance", { body: { balance: "-5" } });
	assert.equal(bad.status, 400);

	await call("POST", "/api/debug/reset-balance");
});

test("simulate injects latency, then can be turned back off", async () => {
	const { sessionToken: token } = await newSession();
	const armed = await call("POST", "/api/debug/simulate", { body: { latencyMs: 120 } });
	assert.equal(armed.json.simulation.latencyMs, 120);

	const t0 = Date.now();
	await call("GET", "/api/game/balance", { token });
	assert.ok(Date.now() - t0 >= 100, "request should have been delayed");

	await call("POST", "/api/debug/simulate", { body: { latencyMs: 0 } });
	const t1 = Date.now();
	await call("GET", "/api/game/balance", { token });
	assert.ok(Date.now() - t1 < 100, "delay should be gone");
});

test("simulate errorRate 1 fails other routes but not the debug routes themselves", async () => {
	const { sessionToken: token } = await newSession();
	await call("POST", "/api/debug/simulate", { body: { errorRate: 1 } });

	const failed = await call("GET", "/api/game/balance", { token });
	assert.equal(failed.status, 500);
	assert.equal(failed.json.error.code, "simulated_error");

	// The escape hatch: /api/debug/* is exempt, so this still works.
	assert.equal((await call("POST", "/api/debug/simulate", { body: { errorRate: 0 } })).status, 200);
	assert.equal((await call("GET", "/api/game/balance", { token })).status, 200);

	assert.equal((await call("POST", "/api/debug/simulate", { body: { errorRate: 2 } })).status, 400);
});

test("reset-session kills every token", async () => {
	const { sessionToken: token } = await newSession();
	assert.equal((await call("GET", "/api/game/balance", { token })).status, 200);

	assert.equal((await call("POST", "/api/debug/reset-session")).status, 200);

	const dead = await call("GET", "/api/game/balance", { token });
	assert.equal(dead.status, 401);
	assert.equal(dead.json.error.code, "invalid_session");
});

test("a browser on another origin can reach the API: the preflight is answered and responses allow it", async () => {
	const preflight = await fetch(`${base}/api/game/play`, {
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
