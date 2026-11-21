// Run: pnpm test:server  (node --test, no framework)
//
// The shared round engine (BUILD-PLAN Phase 3), driven by mock timers and — where a scenario needs a specific
// outcome such as a tie — a stub roll. No HTTP, no websockets.

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";

import { createRoundLoop, payoutCents, settleBets } from "./roundLoop.ts";
import { setForcedOutcome } from "../debug-state.ts";
import { hashSeed } from "../rng.ts";
import type { DiceOutcome, DicePlayback } from "../rounds.ts";
import { createSession } from "../sessions.ts";
import { type Colour, COLOURS } from "../sim/config.ts";
import { FIXTURE_ODDS } from "../test-books.ts";

const TIMING = { betting: 10_000, announce: 2_000, results: 5_000 };
const PLAYBACK_S = 4;
/** Betting window + announcement + playback: when a stubbed round has settled. */
const SETTLED_AT = TIMING.betting + TIMING.announce + PLAYBACK_S * 1000;

/** A hand-made outcome with the given winners; every other die survives with a lower score. Every die rests on a 10
 *  outside the bullseye, so a win is a plain one unless `earned` gives the winners a face or a distance. */
function outcomeOf(winners: Colour[], earned: { face?: number; distance?: number } = {}): DiceOutcome {
	return {
		version: "stub",
		order: [...COLOURS],
		throws: [],
		dice: COLOURS.map(colour => ({
			colour,
			face: winners.includes(colour) ? (earned.face ?? 10) : 10,
			distance: winners.includes(colour) ? (earned.distance ?? 5) : 5,
			eliminated: false,
			score: winners.includes(colour) ? 9 : 5,
			position: [0, 0, 1],
			orientation: [1, 0, 0, 0]
		})),
		winners
	} as DiceOutcome;
}

function stubRoll(winners: Colour[]) {
	return () => ({
		outcome: outcomeOf(winners),
		playback: { keyframeHz: 30, keyframes: [], thrownAt: [0, 1, 2, 3], duration: PLAYBACK_S } as DicePlayback
	});
}

beforeEach(() => mock.timers.enable({ apis: ["setTimeout", "Date"] }));
afterEach(() => {
	mock.timers.reset();
	setForcedOutcome({});
});

const bet = (cents: number, colour: Colour, id = "b") => ({
	id,
	colour,
	stakeCents: cents,
	status: "open" as const,
	payoutCents: 0,
	session: createSession(id)
});

/** Advances the mock clock in 1 s steps so timers scheduled by earlier timers fire within the same call. */
const advance = (ms: number) => {
	for (let t = 0; t < ms; t += 1000) mock.timers.tick(Math.min(1000, ms - t));
};

const failsWith = (code: string) => (e: { code?: string }) => e.code === code;

test("payoutCents is stake × multiplier in whole cents, halves rounding up", () => {
	assert.equal(payoutCents(1000, 3.8), 3800);
	assert.equal(payoutCents(1000, 1.9), 1900);
	assert.equal(payoutCents(1000, 1.27), 1270);
	assert.equal(payoutCents(5, 3.8), 19);
});

test("settleBets pays winners, not losers, splits ties, and refunds when nobody won", () => {
	const winner = bet(1000, "red", "w");
	const loser = bet(1000, "blue", "l");
	settleBets([winner, loser], outcomeOf(["red"]), FIXTURE_ODDS);
	assert.deepEqual([winner.status, winner.payoutCents], ["won", 3800]);
	assert.deepEqual([loser.status, loser.payoutCents], ["lost", 0]);

	const a = bet(1000, "red", "a");
	const b = bet(1000, "green", "b");
	const c = bet(1000, "blue", "c");
	settleBets([a, b, c], outcomeOf(["red", "green"]), FIXTURE_ODDS);
	assert.deepEqual([a.payoutCents, b.payoutCents, c.payoutCents], [1900, 1900, 0]);

	const refunded = bet(1000, "red", "r");
	settleBets([refunded], outcomeOf([]), FIXTURE_ODDS);
	assert.deepEqual([refunded.status, refunded.payoutCents], ["refunded", 1000]);
});

test("settleBets pays a winning die by what it earned: a 20, the bullseye, or both", () => {
	const paid = (earned: { face?: number; distance?: number }, winners: Colour[] = ["red"]) => {
		const b = bet(1000, "red", "t");
		settleBets([b], outcomeOf(winners, earned), FIXTURE_ODDS);
		return b.payoutCents;
	};
	assert.equal(paid({ face: 20 }), 6000);
	assert.equal(paid({ distance: 1.2 }), 8000);
	assert.equal(paid({ face: 20, distance: 1.2 }), 40000);
	// Inside means within the radius, the edge included, exactly as the SDK counts it.
	assert.equal(paid({ distance: 2 }), 8000);
	assert.equal(paid({ distance: 2.01 }), 3800);
	// Tied winners split their die's payout.
	assert.equal(paid({ face: 20, distance: 1.2 }, ["red", "green"]), 20000);
	// A 20 or a bullseye on a die that did not win earns nothing.
	const lost = bet(1000, "blue", "x");
	settleBets([lost], outcomeOf(["red"], { face: 20, distance: 1 }), FIXTURE_ODDS);
	assert.equal(lost.payoutCents, 0);
});

test("settling twice cannot pay twice", () => {
	const b = bet(1000, "red", "dup");
	settleBets([b], outcomeOf(["red"]), FIXTURE_ODDS);
	const afterFirst = b.session.balance;
	settleBets([b], outcomeOf(["red"]), FIXTURE_ODDS);
	assert.equal(b.session.balance, afterFirst);
	assert.equal(afterFirst, "1038.00");
});

test("a round walks betting → playing → results, then the next betting window opens", () => {
	const loop = createRoundLoop({ odds: FIXTURE_ODDS, timing: TIMING, roll: stubRoll(["red"]) });
	loop.start();
	const first = loop.snapshot();
	assert.equal(first.phase, "betting");
	assert.equal(first.number, 1);
	assert.equal(first.deadline - first.serverTime, TIMING.betting);

	advance(TIMING.betting);
	assert.equal(loop.snapshot().phase, "playing");
	advance(TIMING.announce + PLAYBACK_S * 1000);
	assert.equal(loop.snapshot().phase, "results");
	advance(TIMING.results);
	const next = loop.snapshot();
	assert.equal(next.phase, "betting");
	assert.equal(next.number, 2);
	assert.notEqual(next.roundId, first.roundId);
	loop.stop();
});

test("no outcome information is visible while betting is open; the seed commitment is", () => {
	const loop = createRoundLoop({ odds: FIXTURE_ODDS, timing: TIMING, roll: stubRoll(["red"]) });
	loop.start();
	const open = loop.snapshot();
	assert.match(open.serverSeedHash, /^[0-9a-f]{64}$/);
	for (const key of ["order", "outcome", "playback", "serverSeed", "winners"]) {
		assert.equal(key in open, false, `${key} leaked during betting`);
	}
	loop.stop();
});

test("bets after the window closes are rejected", () => {
	const loop = createRoundLoop({ odds: FIXTURE_ODDS, timing: TIMING, roll: stubRoll(["red"]) });
	loop.start();
	const session = createSession("late");
	advance(TIMING.betting);
	assert.throws(() => loop.placeBet(session, 1000, "red"), failsWith("betting_closed"));
	assert.equal(session.balance, "1000.00");
	loop.stop();
});

test("one colour per player: changing colour replaces the bet and only the latest stake is held", () => {
	const loop = createRoundLoop({ odds: FIXTURE_ODDS, timing: TIMING, roll: stubRoll(["red"]) });
	loop.start();
	const session = createSession("fickle");
	loop.placeBet(session, 1000, "red");
	assert.equal(session.balance, "990.00");
	const swapped = loop.placeBet(session, 2500, "blue");
	assert.equal(swapped.colour, "blue");
	assert.equal(session.balance, "975.00");
	assert.equal(loop.betFor("fickle")?.colour, "blue");
	// Repeating the same request is idempotent: no second debit.
	loop.placeBet(session, 2500, "blue");
	assert.equal(session.balance, "975.00");
	loop.stop();
});

test("bad bets are rejected without touching the balance", () => {
	const loop = createRoundLoop({ odds: FIXTURE_ODDS, timing: TIMING, roll: stubRoll(["red"]) });
	loop.start();
	const session = createSession("bad");
	assert.throws(() => loop.placeBet(session, 1000, "pink"), failsWith("invalid_colour"));
	assert.throws(() => loop.placeBet(session, 10_000_000, "red"), failsWith("insufficient_balance"));
	assert.equal(session.balance, "1000.00");
	loop.stop();
});

test("winning bets are credited when the round settles, with nobody connected", () => {
	const loop = createRoundLoop({ odds: FIXTURE_ODDS, timing: TIMING, roll: stubRoll(["green"]) });
	loop.start();
	const winner = createSession("winner");
	const loser = createSession("loser");
	loop.placeBet(winner, 1000, "green");
	loop.placeBet(loser, 1000, "red");
	advance(SETTLED_AT);
	assert.equal(loop.snapshot().phase, "results");
	assert.equal(winner.balance, "1028.00"); // 1000 − 10 + 38
	assert.equal(loser.balance, "990.00");
	assert.equal(loop.betFor("winner")?.status, "won");
	assert.equal(loop.betFor("winner")?.payout, "38.00");
	assert.equal(loop.betFor("loser")?.status, "lost");
	loop.stop();
});

test("the seed is revealed at results and matches the commitment; a mid-round snapshot carries the playback", () => {
	const loop = createRoundLoop({ odds: FIXTURE_ODDS, timing: TIMING, roll: stubRoll(["red"]) });
	loop.start();
	const hash = loop.snapshot().serverSeedHash;
	advance(TIMING.betting + 1_000);
	const mid = loop.snapshot(); // what a player who reconnects now receives
	assert.equal(mid.phase, "playing");
	assert.ok(mid.outcome && mid.playback);
	assert.equal(mid.playbackStartsAt, mid.deadline - PLAYBACK_S * 1000);
	assert.equal("serverSeed" in mid, false);
	advance(SETTLED_AT - TIMING.betting - 1_000);
	assert.equal(hashSeed(loop.snapshot().serverSeed as string), hash);
	loop.stop();
});

test("subscribers hear every phase change, and a round settles without any", () => {
	const loop = createRoundLoop({ odds: FIXTURE_ODDS, timing: TIMING, roll: stubRoll(["red"]) });
	const kinds: string[] = [];
	const off = loop.subscribe(e => kinds.push(`${e.kind}:${e.round.phase}`));
	loop.start();
	advance(SETTLED_AT);
	off();
	assert.deepEqual(kinds, ["state:betting", "state:playing", "settled:results"]);
	loop.stop();
});

test("a forced winner (debug) yields a real physics round that colour wins alone", () => {
	setForcedOutcome({ winner: "purple" });
	const loop = createRoundLoop({ odds: FIXTURE_ODDS, timing: TIMING });
	loop.start();
	advance(TIMING.betting);
	const snap = loop.snapshot();
	assert.deepEqual(snap.outcome?.winners, ["purple"]);
	assert.equal(snap.forced, true);
	loop.stop();
});

test("settled rounds are kept for lookup by id, and each player's bets for their history", () => {
	const loop = createRoundLoop({ odds: FIXTURE_ODDS, timing: TIMING, roll: stubRoll(["blue"]) });
	loop.start();
	const first = loop.snapshot().roundId;
	const session = createSession("hist");
	loop.placeBet(session, 1000, "blue");
	advance(SETTLED_AT + TIMING.results); // settled, and the next round is now current

	const found = loop.getRound(first);
	assert.equal(found?.phase, "results");
	assert.equal(found?.playback, undefined); // the large keyframe payload is not kept
	assert.ok(found?.serverSeed); // revealed, so the round can be verified
	assert.equal(loop.getRound("nope"), undefined);

	const [entry] = loop.historyFor("hist");
	assert.deepEqual(
		[entry.roundId, entry.colour, entry.status, entry.payout, entry.winners],
		[first, "blue", "won", "38.00", ["blue"]]
	);
	assert.deepEqual(loop.historyFor("someone-else"), []);

	loop.clearHistory();
	assert.deepEqual(loop.historyFor("hist"), []);
	loop.stop();
});
