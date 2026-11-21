// Reads the Stake Math SDK's published files (math/games/dice_magic -> server/data): index.json, one lookup table and one
// compressed books file per bet mode. The server never decides an outcome - it picks a book by its weight and pays the
// book's payoutMultiplier (ARCHITECTURE §42). A mode loads on first use; a books file is ~150 MB of text, so only the
// line offsets are indexed and the one book picked is parsed.

import { randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { zstdDecompressSync } from "node:zlib";

export interface Book {
	id: number;
	/** Integer, 100 = 1.0x the stake. */
	payoutMultiplier: number;
	events: { type: string; [key: string]: unknown }[];
}

interface Mode {
	text: Buffer;
	/** Start offset of each book's line in `text`, indexed by sim id. */
	starts: number[];
	ends: number[];
	ids: number[];
	/** cumulative[i] = sum of the weights of books 0..i. */
	cumulative: number[];
	multipliers: number[];
	/** The mode's cost multiplier from index.json: a bet costs this times the stake. */
	cost: number;
}

// ponytail: one resident mode, ~0.3 s reload when the colour changes; keep more modes if memory allows.
const modes = new Map<string, Mode>();

function loadMode(dir: string, name: string): Mode {
	const index = JSON.parse(readFileSync(join(dir, "index.json"), "utf8")) as {
		modes: { name: string; cost?: number; events: string; weights: string }[];
	};
	const entry = index.modes.find(m => m.name === name);
	if (!entry) throw new Error(`No bet mode "${name}" in ${dir}/index.json`);

	const text = zstdDecompressSync(readFileSync(join(dir, entry.events)));
	const starts: number[] = [];
	const ends: number[] = [];
	for (let at = 0; at < text.length;) {
		const end = text.indexOf("\n", at);
		const stop = end === -1 ? text.length : end;
		if (stop > at) {
			starts.push(at);
			ends.push(stop);
		}
		at = stop + 1;
	}

	const ids: number[] = [];
	const cumulative: number[] = [];
	const multipliers: number[] = [];
	let total = 0;
	for (const line of readFileSync(join(dir, entry.weights), "utf8").split("\n")) {
		if (!line.trim()) continue;
		const [id, weight, payout] = line.split(",").map(Number);
		total += weight;
		ids.push(id);
		cumulative.push(total);
		multipliers.push(payout);
	}
	if (ids.length !== starts.length) throw new Error(`${name}: ${ids.length} weights but ${starts.length} books`);
	return { text, starts, ends, ids, cumulative, multipliers, cost: entry.cost ?? 1 };
}

const bookAt = (m: Mode, i: number): Book => JSON.parse(m.text.toString("utf8", m.starts[i], m.ends[i])) as Book;

function modeOf(dir: string, mode: string): Mode {
	let m = modes.get(mode);
	if (!m) {
		modes.clear();
		modes.set(mode, (m = loadMode(dir, mode)));
	}
	return m;
}

/** The book `id` (its simulation id, which a replay names as `event`) in `mode`, with the mode's cost multiplier; null if there is none. */
export function getBook(dir: string, mode: string, id: number): { book: Book; cost: number } | null {
	const m = modeOf(dir, mode);
	const i = m.ids.indexOf(id);
	return i === -1 ? null : { book: bookAt(m, i), cost: m.cost };
}

/** The book at row `i`, refusing one whose lookup row disagrees with it about what it pays. */
function checked(mode: string, m: Mode, i: number): Book {
	const book = bookAt(m, i);
	if (book.payoutMultiplier !== m.multipliers[i]) {
		throw new Error(
			`${mode}: book ${book.id} pays ${book.payoutMultiplier} but its lookup row says ${m.multipliers[i]}`
		);
	}
	return book;
}

/** Picks a book from `mode` at random, in proportion to its weight. */
export function pickBook(dir: string, mode: string): Book {
	const m = modeOf(dir, mode);
	const draw = randomInt(m.cumulative[m.cumulative.length - 1]);
	let lo = 0;
	let hi = m.cumulative.length - 1;
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if (m.cumulative[mid] > draw) hi = mid;
		else lo = mid + 1;
	}
	return checked(mode, m, lo);
}

/**
 * A random book from `mode` that passes `accept`, or null if none does. For dev-forced outcomes, where the wanted round
 * can be rare (a jackpot is about one book in a thousand), so drawing by weight until one fits would often give up:
 * this tries every book, in random order, and ignores the weights.
 */
export function findBook(dir: string, mode: string, accept: (book: Book) => boolean): Book | null {
	const m = modeOf(dir, mode);
	const order = m.ids.map((_, i) => i);
	for (let i = order.length - 1; i > 0; i--) {
		const j = randomInt(i + 1);
		[order[i], order[j]] = [order[j], order[i]];
	}
	for (const i of order) {
		const book = checked(mode, m, i);
		if (accept(book)) return book;
	}
	return null;
}

/** Forgets every loaded mode, so the next pick reads the files again (tests point `dir` somewhere new). */
export function clearBooks(): void {
	modes.clear();
}
