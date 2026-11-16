// Run: pnpm test:server  (node --test, no framework)
//
// HTTP-level tests for the /api/debug/* development controls.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { roundLoop, TIMING } from "../roundLoop.ts";
import { startBody, startTestServer } from "../test-client.ts";

import "../routes/operator.ts";
import "../routes/session.ts";
import "../routes/game.ts";
import "../routes/debug.ts";

const { base, call, newSession } = startTestServer(3011);

before(() => {
	TIMING.betting = 120_000;
	roundLoop.start();
});
after(() => roundLoop.stop());

test("force-outcome pins the winning colour, and {} clears it", async () => {
	const forced = await call("POST", "/api/debug/force-outcome", { body: { winner: "green" } });
	assert.equal(forced.status, 200);
	assert.deepEqual(forced.json.forcedOutcome, { winner: "green" });

	const cleared = await call("POST", "/api/debug/force-outcome", { body: {} });
	assert.deepEqual(cleared.json.forcedOutcome, {});
});

test("force-outcome rejects a colour that isn't one of the dice", async () => {
	const bad = await call("POST", "/api/debug/force-outcome", { body: { winner: "pink" } });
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

test("add-funds credits the caller's own wallet and leaves other players alone", async () => {
	const me = await newSession();
	const other = await newSession();

	const added = await call("POST", "/api/debug/add-funds", { token: me.sessionToken, body: { amount: "250.50" } });
	assert.equal(added.status, 200);
	assert.equal(added.json.balance, "1250.50");
	assert.equal((await call("GET", "/api/game/balance", { token: me.sessionToken })).json.balance, "1250.50");
	assert.equal((await call("GET", "/api/game/balance", { token: other.sessionToken })).json.balance, "1000.00");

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
	assert.equal((await call("GET", "/api/game/balance", { token })).json.balance, "1000.00");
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
