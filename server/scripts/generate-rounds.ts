// Generates the dice rounds the Stake Math SDK turns into books (BUILD-PLAN Phase B): runs the PHYSICS_V2 simulation
// once per round id and writes math/games/dice_magic/rounds/<id>.json. Deterministic — round i is always the same
// from MASTER_SEED — so regenerating yields identical books. Run through `pnpm math:build`.
//
//   node server/scripts/generate-rounds.ts [--rounds 5000] [--workers 15]

import { mkdirSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";

import { rollDiceRound } from "../src/rounds.ts";
import { PHYSICS_V2 } from "../src/sim/config.ts";

const MASTER_SEED = "dice-magic-books-v1";
const CLIENT_SEED = "dice-magic";
const OUT_DIR = fileURLToPath(new URL("../../math/games/dice_magic/rounds/", import.meta.url));

interface Job {
	rounds: number;
	worker: number;
	workers: number;
}

/** Nonce step between re-rolls of the same round id. */
const RETRY_STEP = 1_000_000;
/** A round that plays longer than this (seconds) is rolled again: normal ones take about 5. */
const MAX_ROUND_SECONDS = 8;

/**
 * Rolls round `id`. About 1 in 500 V2 rounds ends with a die balanced on another that takes a long time to settle, or
 * never does (the safety cut-off is 20 s), so the replay would drag: those are rolled again with a derived nonce, so the
 * books stay deterministic.
 */
function rollSettled(id: number) {
	for (let attempt = 0; attempt < 20; attempt++) {
		const roll = rollDiceRound(MASTER_SEED, CLIENT_SEED, id + attempt * RETRY_STEP, PHYSICS_V2);
		if (roll.playback.duration < MAX_ROUND_SECONDS) return roll;
	}
	throw new Error(`Round ${id} never settled`);
}

function generate({ rounds, worker, workers }: Job): number {
	let written = 0;
	for (let id = worker; id < rounds; id += workers) {
		const { outcome, playback } = rollSettled(id);
		// Throws are for replaying the physics, not for showing the round, so they stay out of the book.
		const { version, order, dice, winners } = outcome;
		writeFileSync(`${OUT_DIR}${id}.json`, JSON.stringify({ id, version, order, dice, winners, ...playback }));
		written++;
	}
	return written;
}

const arg = (name: string, fallback: number) => {
	const i = process.argv.indexOf(`--${name}`);
	return i > 0 ? Number(process.argv[i + 1]) : fallback;
};

if (isMainThread) {
	const rounds = arg("rounds", 5000);
	const workers = arg("workers", Math.max(1, cpus().length - 1));
	mkdirSync(OUT_DIR, { recursive: true });
	const started = Date.now();
	let done = 0;
	await Promise.all(
		Array.from(
			{ length: workers },
			(_, worker) =>
				new Promise<void>((resolve, reject) => {
					const w = new Worker(new URL(import.meta.url), { workerData: { rounds, worker, workers } satisfies Job });
					w.on("message", n => {
						done += n;
					});
					w.on("error", reject);
					w.on("exit", () => resolve());
				})
		)
	);
	console.log(`Wrote ${done} rounds to ${OUT_DIR} in ${((Date.now() - started) / 1000).toFixed(1)}s`);
} else {
	parentPort?.postMessage(generate(workerData as Job));
}
