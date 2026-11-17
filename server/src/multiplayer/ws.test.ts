// Run: pnpm test:server  (node --test, no framework)
//
// Real websocket round trips against a real http server: auth on upgrade, an immediate snapshot on connect (reconnect
// recovery), and per-player broadcasts of every phase change.

import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, before, test } from "node:test";

import WebSocket from "ws";

import { createRoundLoop } from "./roundLoop.ts";
import { attachWs } from "./ws.ts";
import { createSession } from "../sessions.ts";
import { FIXTURE_ODDS } from "../test-books.ts";

/** The fields of a server message these tests read. */
interface Msg {
	type: string;
	bet: { colour: string } | null;
	round: {
		phase: string;
		deadline: number;
		serverTime: number;
		serverSeedHash: string;
		outcome?: unknown;
		playback?: unknown;
		playbackStartsAt?: number;
	};
}

const PORT = 3031;
// Short real timings: this file exercises the transport, not the schedule (roundLoop.test.ts owns that).
const loop = createRoundLoop({ odds: FIXTURE_ODDS, timing: { betting: 400, announce: 100, results: 400 } });
let server: Server;

before(
	() =>
		new Promise<void>(resolve => {
			server = createServer();
			attachWs(server, loop);
			server.listen(PORT, () => {
				loop.start();
				resolve();
			});
		})
);
after(() => {
	loop.stop();
	server.closeAllConnections();
	return new Promise<void>(resolve => server.close(() => resolve()));
});

const url = (token: string) => `ws://127.0.0.1:${PORT}/ws?token=${token}`;

/** Opens a socket and resolves with it plus a queue-backed `next()` for incoming messages. */
function connect(token: string) {
	const ws = new WebSocket(url(token));
	const queue: Msg[] = [];
	const waiters: ((m: Msg) => void)[] = [];
	ws.on("message", raw => {
		const msg = JSON.parse(String(raw)) as Msg;
		const w = waiters.shift();
		if (w) w(msg);
		else queue.push(msg);
	});
	const next = () =>
		new Promise<Msg>(resolve => {
			const m = queue.shift();
			if (m) resolve(m);
			else waiters.push(resolve);
		});
	return new Promise<{ ws: WebSocket; next: () => Promise<Msg> }>((resolve, reject) => {
		ws.once("open", () => resolve({ ws, next }));
		ws.once("error", reject);
	});
}

test("a connection without a valid session token is refused", async () => {
	await assert.rejects(connect("nope"), /401/);
});

test("connecting sends the current round and the player's own bet immediately", async () => {
	const session = createSession("ws-snap");
	const { ws, next } = await connect(session.sessionToken);
	const first = await next();
	assert.equal(first.type, "state");
	assert.equal(
		first.round.phase === "betting" || first.round.phase === "playing" || first.round.phase === "results",
		true
	);
	assert.match(first.round.serverSeedHash, /^[0-9a-f]{64}$/);
	assert.equal(first.bet, null);
	ws.close();
});

test("phase changes are broadcast, each carrying that player's own bet", async () => {
	const a = createSession("ws-a");
	const b = createSession("ws-b");
	const ca = await connect(a.sessionToken);
	const cb = await connect(b.sessionToken);
	await ca.next();
	await cb.next();
	// Wait for a fresh betting window so there is time to bet.
	let msg = await ca.next();
	while (!(msg.round.phase === "betting" && msg.round.deadline - msg.round.serverTime > 250)) msg = await ca.next();
	loop.placeBet(a, 1000, "red");
	// Next broadcast: the round locks and starts playing.
	let playing = await ca.next();
	while (playing.round.phase !== "playing") playing = await ca.next();
	assert.equal(playing.bet?.colour, "red");
	assert.ok(playing.round.outcome && playing.round.playback);
	let other = await cb.next();
	while (other.round.phase !== "playing") other = await cb.next();
	assert.equal(other.bet, null); // b never bet; a's bet is not leaked to b
	ca.ws.close();
	cb.ws.close();
});

test("a player who reconnects mid-round gets a snapshot with the playback to resume from", async () => {
	const session = createSession("ws-late");
	const probe = await connect(session.sessionToken);
	await probe.next();
	let m = await probe.next();
	while (m.round.phase !== "playing") m = await probe.next();
	probe.ws.close();
	const again = await connect(session.sessionToken);
	const snap = await again.next();
	assert.equal(snap.type, "state");
	assert.ok(snap.round.playback && snap.round.playbackStartsAt);
	again.ws.close();
});
