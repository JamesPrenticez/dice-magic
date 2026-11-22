import { describe, expect, it } from "vitest";

import { COMMENTARY_SECONDS, commentaryAt } from "./commentary";
import { makeDice, makeDiceRound } from "./roundFixtures";

const round = makeDiceRound({
	thrownAt: [0, 1.2, 3.6, 2.4],
	throws: [
		{ colour: "red", kind: "drive" },
		{ colour: "green", kind: "strike", target: "red" },
		{ colour: "purple", kind: "lob" },
		{ colour: "blue", kind: "strike", target: "green" }
	],
	knockouts: [{ by: "blue", victim: "green", at: 4.4 }]
});

describe("commentaryAt", () => {
	it("says nothing before the first throw and once a line has had its time", () => {
		expect(commentaryAt(round, -1)).toBeNull();
		expect(commentaryAt(round, 4.4 + COMMENTARY_SECONDS + 0.1)).toBeNull();
	});

	it("describes each throw as it is made, naming a strike's target", () => {
		expect(commentaryAt(round, 0.1)?.text).toBe("Red rolls it gently to the middle");
		expect(commentaryAt(round, 1.3)?.text).toBe("Green fires straight at Red!");
		expect(commentaryAt(round, 2.5)?.text).toBe("Purple lobs it high towards the middle");
		expect(commentaryAt(round, 3.7)?.text).toBe("Blue fires straight at Green!");
	});

	it("announces a knock-out, and gives a new id to each line", () => {
		const ko = commentaryAt(round, 4.5);
		expect(ko?.text).toBe("Blue knocks Green out of the arena!");
		expect(ko?.id).not.toBe(commentaryAt(round, 3.7)?.id);
	});

	it("names a die that goes off the edge on its own once its keyframes cross the rim", () => {
		const solo = makeDiceRound({
			throws: [{ colour: "red", kind: "strike" }],
			keyframeHz: 1,
			keyframes: [
				[
					[0, 0, 1],
					[3, 0, 1],
					[6, 0, 1],
					[9, 0, 1]
				],
				[
					[30, 0, 1],
					[3, 0, 1],
					[6, 0, 1],
					[9, 0, 1]
				]
			].map(frame => frame.map(([x, y, z]) => [x, y, z, 1, 0, 0, 0])),
			thrownAt: [0, 9, 9, 9],
			dice: makeDice().map(d => (d.colour === "red" ? { ...d, eliminated: true, score: null } : d))
		});
		expect(commentaryAt(solo, 1.2)?.text).toBe("Red overshoots and falls off the edge");
	});

	it("is silent for a round recorded without throw types", () => {
		expect(commentaryAt(makeDiceRound(), 1)).toBeNull();
	});
});
