// Statistical check of the dice game (DICE-MAGIC-SPEC §11, BUILD-PLAN Phase 6): simulates many rounds across all CPU
// cores and reports win rates, faces, distances, scores, eliminations, ties, throw-order bias and the simulated RTP
// of a flat bet on each colour at WIN_MULTIPLIER.
//
//   pnpm simulate                      100,000 rounds
//   pnpm simulate --rounds 5000        a quick look
//   pnpm simulate --workers 4          fewer threads (default: every core but one)
//   pnpm simulate --json out.json      also write the raw numbers
//
// Rounds are rolled exactly as the live server rolls them (rollDiceRound), under a fixed seed pair, so a run is
// reproducible. The report is only as good as the physics config it ran under: re-run after touching PHYSICS_V1.

import { writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";

import { WIN_MULTIPLIER } from "../src/constants.ts";
import { payoutCents } from "../src/roundLoop.ts";
import { rollDiceRound } from "../src/rounds.ts";
import { COLOURS, PHYSICS_V1 } from "../src/sim/config.ts";

const SERVER_SEED = "simulate-batch";
const CLIENT_SEED = "dice-magic";
/** Score histogram: whole-number buckets from LOW up to HIGH, with the ends open. */
const LOW = -30;
const HIGH = 20;

interface Stats {
	rounds: number;
	timedOut: number;
	noWinner: number;
	ties: number;
	eliminated: number;
	durationSum: number;
	/** Per colour. */
	colours: {
		winShare: number;
		soloWins: number;
		survived: number;
		faceSum: number;
		distanceSum: number;
		scoreSum: number;
		eliminated: number;
	}[];
	/** Wins (shared equally between ties) by throwing position, first to last. */
	winsByPosition: number[];
	winnerScoreSum: number;
	/** Counts of each outcome of a bet: 0 = lost, 1 = won alone, 2 = won a tie, 3 = refunded. */
	betOutcomes: number[];
	/** Histogram of surviving dice's scores. */
	scoreBuckets: number[];
	/** Summed payout of a flat 1.00 bet on each colour, in cents. */
	payoutCents: number[];
}

const emptyStats = (): Stats => ({
	rounds: 0,
	timedOut: 0,
	noWinner: 0,
	ties: 0,
	eliminated: 0,
	durationSum: 0,
	colours: COLOURS.map(() => ({
		winShare: 0,
		soloWins: 0,
		survived: 0,
		faceSum: 0,
		distanceSum: 0,
		scoreSum: 0,
		eliminated: 0
	})),
	winsByPosition: [0, 0, 0, 0],
	winnerScoreSum: 0,
	betOutcomes: [0, 0, 0, 0],
	scoreBuckets: new Array(HIGH - LOW + 1).fill(0),
	payoutCents: COLOURS.map(() => 0)
});

function simulateRange(from: number, to: number, tick: () => void): Stats {
	const s = emptyStats();
	for (let nonce = from; nonce < to; nonce++) {
		const { outcome, playback } = rollDiceRound(SERVER_SEED, CLIENT_SEED, nonce);
		s.rounds++;
		s.durationSum += playback.duration;
		if (playback.duration >= PHYSICS_V1.maxSeconds) s.timedOut++;
		const { winners, dice, order } = outcome;
		if (!winners.length) s.noWinner++;
		if (winners.length > 1) s.ties++;

		dice.forEach((die, i) => {
			const c = s.colours[i];
			if (die.eliminated) {
				c.eliminated++;
				s.eliminated++;
			} else {
				c.survived++;
				c.faceSum += die.face;
				c.distanceSum += die.distance;
				c.scoreSum += die.score as number;
				const bucket = Math.min(Math.max(Math.floor(die.score as number), LOW), HIGH) - LOW;
				s.scoreBuckets[bucket]++;
			}
			const won = winners.includes(die.colour);
			if (won) {
				c.winShare += 1 / winners.length;
				if (winners.length === 1) c.soloWins++;
				s.winsByPosition[order.indexOf(die.colour)] += 1 / winners.length;
				s.winnerScoreSum += (die.score as number) / winners.length;
			}
			// A flat 1.00 bet on this colour, settled exactly as roundLoop.settleBets does.
			const kind = !winners.length ? 3 : won ? (winners.length === 1 ? 1 : 2) : 0;
			s.betOutcomes[kind]++;
			s.payoutCents[i] += kind === 3 ? 100 : won ? payoutCents(100, WIN_MULTIPLIER, winners.length) : 0;
		});
		if (nonce % 50 === 0) tick();
	}
	return s;
}

function merge(a: Stats, b: Stats): Stats {
	const add = (x: number[], y: number[]) => x.map((v, i) => v + y[i]);
	return {
		rounds: a.rounds + b.rounds,
		timedOut: a.timedOut + b.timedOut,
		noWinner: a.noWinner + b.noWinner,
		ties: a.ties + b.ties,
		eliminated: a.eliminated + b.eliminated,
		durationSum: a.durationSum + b.durationSum,
		colours: a.colours.map((c, i) => {
			const d = b.colours[i];
			return {
				winShare: c.winShare + d.winShare,
				soloWins: c.soloWins + d.soloWins,
				survived: c.survived + d.survived,
				faceSum: c.faceSum + d.faceSum,
				distanceSum: c.distanceSum + d.distanceSum,
				scoreSum: c.scoreSum + d.scoreSum,
				eliminated: c.eliminated + d.eliminated
			};
		}),
		winsByPosition: add(a.winsByPosition, b.winsByPosition),
		winnerScoreSum: a.winnerScoreSum + b.winnerScoreSum,
		betOutcomes: add(a.betOutcomes, b.betOutcomes),
		scoreBuckets: add(a.scoreBuckets, b.scoreBuckets),
		payoutCents: add(a.payoutCents, b.payoutCents)
	};
}

const pct = (x: number, digits = 2) => `${(x * 100).toFixed(digits)}%`;

/** χ² of observed counts against an even split. Critical values for 3 d.f.: 7.81 (p = .05), 11.34 (p = .01). */
function chiSquare(observed: number[]): number {
	const expected = observed.reduce((s, x) => s + x, 0) / observed.length;
	return observed.reduce((s, x) => s + (x - expected) ** 2 / expected, 0);
}

function report(s: Stats): string {
	const n = s.rounds;
	const dice = n * COLOURS.length;
	const survivors = dice - s.eliminated;
	const lines: string[] = [];
	const out = (line = "") => lines.push(line);

	out(`Dice Magic batch — ${n.toLocaleString()} rounds, ${PHYSICS_V1.version}, multiplier ×${WIN_MULTIPLIER}`);
	out(
		`avg round ${(s.durationSum / n).toFixed(2)} s of physics; ${s.timedOut} hit the ${PHYSICS_V1.maxSeconds} s cut-off`
	);
	out();
	out("Per colour          win %   solo win   eliminated   avg face   avg distance   avg score   RTP (flat bet)");
	COLOURS.forEach((colour, i) => {
		const c = s.colours[i];
		out(
			[
				colour.padEnd(18),
				pct(c.winShare / n).padStart(7),
				pct(c.soloWins / n).padStart(10),
				pct(c.eliminated / n).padStart(12),
				(c.faceSum / c.survived).toFixed(2).padStart(10),
				`${(c.distanceSum / c.survived).toFixed(2)} cm`.padStart(14),
				(c.scoreSum / c.survived).toFixed(2).padStart(11),
				pct(s.payoutCents[i] / 100 / n).padStart(16)
			].join(" ")
		);
	});
	const rtp = s.payoutCents.reduce((a, b) => a + b, 0) / 100 / dice;
	out();
	out(`Simulated RTP, flat bet on any colour: ${pct(rtp)}  (house edge ${pct(1 - rtp)})`);
	out(
		`Colour fairness: χ² = ${chiSquare(s.colours.map(c => c.winShare)).toFixed(2)} on 3 d.f. (fair if < 7.81 at p = .05)`
	);
	out(
		`Throw-order bias: first→last win ${s.winsByPosition.map(w => pct(w / n, 1)).join(" / ")}, χ² = ${chiSquare(s.winsByPosition).toFixed(2)}`
	);
	out();
	out(`Eliminations: ${(s.eliminated / n).toFixed(3)} dice per round (${pct(s.eliminated / dice)} of dice)`);
	out(`Rounds with no winner (all eliminated, stakes refunded): ${pct(s.noWinner / n, 3)}`);
	out(`Rounds with tied winners: ${pct(s.ties / n, 3)}`);
	out(`Average winning score: ${(s.winnerScoreSum / (n - s.noWinner)).toFixed(2)}`);
	out();
	out(
		"Bet outcomes   lost " +
			pct(s.betOutcomes[0] / dice) +
			" | won alone " +
			pct(s.betOutcomes[1] / dice) +
			" | won a tie " +
			pct(s.betOutcomes[2] / dice) +
			" | refunded " +
			pct(s.betOutcomes[3] / dice)
	);
	out();
	out("Surviving dice's score distribution (cm-adjusted, whole-number buckets)");
	const peak = Math.max(...s.scoreBuckets);
	s.scoreBuckets.forEach((count, i) => {
		if (!count) return;
		const label = i === 0 ? `≤${LOW}` : i === s.scoreBuckets.length - 1 ? `≥${HIGH}` : String(LOW + i);
		out(`${label.padStart(4)} ${pct(count / survivors, 1).padStart(6)} ${"█".repeat(Math.round((count / peak) * 40))}`);
	});
	return lines.join("\n");
}

async function main() {
	const args = process.argv.slice(2);
	const flag = (name: string) => args[args.indexOf(name) + 1];
	const rounds = args.includes("--rounds") ? Number(flag("--rounds")) : 100_000;
	const jsonPath = args.includes("--json") ? flag("--json") : undefined;
	const wanted = args.includes("--workers") ? Number(flag("--workers")) : cpus().length - 1;
	const workers = Math.max(1, Math.min(wanted, Math.ceil(rounds / 100)));

	const started = Date.now();
	let done = 0;
	const chunk = Math.ceil(rounds / workers);
	const results = await Promise.all(
		Array.from({ length: workers }, (_, w) => {
			const from = w * chunk;
			const to = Math.min(rounds, from + chunk);
			return new Promise<Stats>((resolve, reject) => {
				const worker = new Worker(new URL(import.meta.url), { workerData: { from, to } });
				worker.on("message", (m: { tick: true } | { stats: Stats }) => {
					if ("tick" in m) {
						done += 50;
						if (done % 2500 === 0)
							process.stderr.write(`\r${Math.min(done, rounds).toLocaleString()} / ${rounds.toLocaleString()} rounds`);
					} else resolve(m.stats);
				});
				worker.on("error", reject);
			});
		})
	);
	process.stderr.write(
		`\r${rounds.toLocaleString()} rounds in ${((Date.now() - started) / 1000).toFixed(0)} s on ${workers} workers\n\n`
	);

	const total = results.reduce(merge);
	console.log(report(total));
	if (jsonPath) writeFileSync(jsonPath, JSON.stringify(total, null, 2));
}

if (isMainThread) await main();
else {
	const { from, to } = workerData as { from: number; to: number };
	parentPort?.postMessage({ stats: simulateRange(from, to, () => parentPort?.postMessage({ tick: true })) });
}
