import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, test } from "node:test";

import { clearBooks, findBook, pickBook } from "./books.ts";
import { writeBooks } from "./test-books.ts";

const rounds = [{ winners: ["red"] }, { winners: [] }, { winners: ["red", "green"] }];
const dir = () => mkdtempSync(join(tmpdir(), "books-"));

beforeEach(clearBooks);

describe("pickBook", () => {
	test("never picks a zero-weight book and always picks the only weighted one", () => {
		const d = dir();
		writeBooks(d, rounds, [0, 1, 0]);
		for (let i = 0; i < 50; i++) assert.equal(pickBook(d, "red").id, 1);
	});

	test("follows the weights", () => {
		const d = dir();
		writeBooks(d, rounds, [1, 3, 0]);
		const counts = [0, 0, 0];
		for (let i = 0; i < 2000; i++) counts[pickBook(d, "blue").id]++;
		assert.equal(counts[2], 0);
		assert.ok(counts[1] > counts[0] * 2 && counts[1] < counts[0] * 4, `got ${counts}`);
	});

	test("finds a book that fits, however rare, ignoring the weights", () => {
		const d = dir();
		writeBooks(d, rounds, [1000, 1000, 0]);
		for (let i = 0; i < 20; i++) {
			const book = findBook(d, "green", b => b.id === 2);
			assert.equal(book?.id, 2);
			assert.equal(book?.payoutMultiplier, 190);
		}
	});

	test("finds a different fitting book each time, and null when none fits", () => {
		const d = dir();
		writeBooks(d, rounds);
		const seen = new Set<number>();
		for (let i = 0; i < 200; i++) seen.add(findBook(d, "red", () => true)!.id);
		assert.equal(seen.size, rounds.length);
		assert.equal(
			findBook(d, "red", () => false),
			null
		);
	});

	test("a lookup row that disagrees with its book is refused", () => {
		const d = dir();
		writeBooks(d, rounds, [0, 0, 1]);
		// Only book 2 can be drawn by weight, and book 2 is the one whose row is wrong.
		writeFileSync(join(d, "lookUpTable_red_0.csv"), "0,0,380\n1,0,100\n2,1,999\n");
		assert.throws(() => pickBook(d, "red"), /lookup row says 999/);
		assert.throws(() => findBook(d, "red", b => b.id === 2), /lookup row says 999/);
	});

	test("an unknown mode or missing files throw", () => {
		const d = dir();
		writeBooks(d, rounds);
		assert.throws(() => pickBook(d, "pink"), /No bet mode/);
		assert.throws(() => pickBook(join(d, "missing"), "red"));
	});
});
