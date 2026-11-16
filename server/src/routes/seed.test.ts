// Run: pnpm test:server  (node --test, no framework)
//
// HTTP-level tests for the provably-fair seed endpoints and POST /api/game/verify.

import assert from "node:assert/strict";
import { test } from "node:test";

import { hashSeed } from "../rng.ts";
import { rollDiceRound } from "../rounds.ts";
import { completeBody, startBody, startTestServer } from "../test-client.ts";

import "../routes/operator.ts";
import "../routes/session.ts";
import "../routes/game.ts";
import "../routes/seed.ts";

const { call, newSession } = startTestServer(3021);

const token = async () => (await newSession()).sessionToken;

async function playRound(t: string) {
	const round = (await call("POST", "/api/game/play", { token: t, body: startBody("1.00") })).json;
	await call("POST", "/api/game/play", { token: t, body: completeBody(round.roundId) });
	return round.roundId as string;
}

test("current exposes the hashed server seed, a client seed and nonce 0", async () => {
	const { status, json } = await call("POST", "/api/seed/current", { token: await token() });
	assert.equal(status, 200);
	assert.match(json.serverSeedHash, /^[0-9a-f]{64}$/);
	assert.ok(typeof json.clientSeed === "string" && json.clientSeed.length > 0);
	assert.equal(json.nonce, 0);
});

test("upcoming is a different commitment from the active server seed", async () => {
	const t = await token();
	const current = (await call("POST", "/api/seed/current", { token: t })).json;
	const upcoming = (await call("POST", "/api/seed/upcoming", { token: t })).json;
	assert.match(upcoming.serverSeedHash, /^[0-9a-f]{64}$/);
	assert.notEqual(upcoming.serverSeedHash, current.serverSeedHash);
});

test("each round consumes the next nonce and records the seed context", async () => {
	const t = await token();
	const d1 = (await call("GET", `/api/game/round/${await playRound(t)}`, { token: t })).json;
	assert.equal(d1.seed.nonce, 0);
	assert.match(d1.seed.serverSeedHash, /^[0-9a-f]{64}$/);

	const d2 = (await call("GET", `/api/game/round/${await playRound(t)}`, { token: t })).json;
	assert.equal(d2.seed.nonce, 1);
	assert.equal(d2.seed.serverSeedHash, d1.seed.serverSeedHash);
});

test("reveal 404s until a server seed has been rotated away", async () => {
	const res = await call("POST", "/api/seed/reveal", { token: await token() });
	assert.equal(res.status, 404);
	assert.equal(res.json.error.code, "nothing_to_reveal");
});

test("rotate reveals the old seed (hash matches), pre-commit becomes active, nonce resets", async () => {
	const t = await token();
	const current = (await call("POST", "/api/seed/current", { token: t })).json;
	const upcoming = (await call("POST", "/api/seed/upcoming", { token: t })).json;

	const rotated = await call("POST", "/api/seed/rotate", { token: t, body: { clientSeed: "my-lucky-seed" } });
	assert.equal(rotated.status, 200);
	assert.equal(rotated.json.clientSeed, "my-lucky-seed");
	assert.equal(rotated.json.nonce, 0);
	assert.equal(rotated.json.serverSeedHash, upcoming.serverSeedHash);

	const revealed = (await call("POST", "/api/seed/reveal", { token: t })).json;
	assert.equal(revealed.serverSeedHash, current.serverSeedHash);
	assert.equal(hashSeed(revealed.serverSeed), current.serverSeedHash);
	assert.equal(revealed.clientSeed, current.clientSeed);
});

test("rotate is blocked while a round is open", async () => {
	const t = await token();
	const round = (await call("POST", "/api/game/play", { token: t, body: startBody("1.00") })).json;

	const blocked = await call("POST", "/api/seed/rotate", { token: t });
	assert.equal(blocked.status, 409);
	assert.equal(blocked.json.error.code, "round_in_progress");

	await call("POST", "/api/game/play", { token: t, body: completeBody(round.roundId) });
	assert.equal((await call("POST", "/api/seed/rotate", { token: t })).status, 200);
});

test("verify re-derives a past round's outcome from its revealed seed triple", async () => {
	const t = await token();
	const detail = (await call("GET", `/api/game/round/${await playRound(t)}`, { token: t })).json;

	// Rotate so the server seed for that round becomes public.
	await call("POST", "/api/seed/rotate", { token: t });
	const revealed = (await call("POST", "/api/seed/reveal", { token: t })).json;

	const verified = await call("POST", "/api/game/verify", {
		token: t,
		body: { serverSeed: revealed.serverSeed, clientSeed: detail.seed.clientSeed, nonce: detail.seed.nonce }
	});
	assert.equal(verified.status, 200);
	assert.equal(verified.json.serverSeedHash, detail.seed.serverSeedHash);
	assert.deepEqual(verified.json.outcome, detail.outcome);
});

test("verify rejects a malformed seed triple", async () => {
	const t = await token();
	for (const body of [
		{ serverSeed: "abc", clientSeed: "x", nonce: -1 },
		{ serverSeed: "abc", clientSeed: "x" },
		{ serverSeed: 1, clientSeed: "x", nonce: 0 }
	]) {
		const bad = await call("POST", "/api/game/verify", { token: t, body });
		assert.equal(bad.status, 400, JSON.stringify(body));
		assert.equal(bad.json.error.code, "invalid_verify_request");
	}
});

test("verify replays the dice simulation: same triple, same throws, finals and winners", async () => {
	const t = await token();
	const body = { serverSeed: "dice-server-seed", clientSeed: "dice-client", nonce: 5 };
	const verified = await call("POST", "/api/game/verify", { token: t, body });
	assert.equal(verified.status, 200);
	assert.deepEqual(verified.json.diceOutcome, rollDiceRound(body.serverSeed, body.clientSeed, body.nonce).outcome);
	const { diceOutcome } = verified.json;
	assert.equal(diceOutcome.version, "physics-v1");
	assert.equal(diceOutcome.order.length, 4);
	assert.equal(diceOutcome.throws.length, 4);
	assert.equal(diceOutcome.dice.length, 4);
	assert.ok(Array.isArray(diceOutcome.winners));
	assert.equal(diceOutcome.keyframes, undefined); // presentation data stays out of the proof
});
