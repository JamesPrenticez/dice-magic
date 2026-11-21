import { describe, expect, it } from "vitest";

import { DEFAULT_REPLAY_AMOUNT, DEFAULT_REPLAY_CURRENCY, readReplayParams, replayParamsFor } from "./replay";

const launch = "replay=true&game=g-1&version=2&mode=blue&event=55";

describe("readReplayParams", () => {
	it("is null for a normal launch, including replay=false and a missing flag", () => {
		expect(readReplayParams("")).toBeNull();
		expect(readReplayParams("?sessionID=s1&game=g-1")).toBeNull();
		expect(readReplayParams("?replay=false&game=g-1")).toBeNull();
	});

	it("reads the round's coordinates and the optional amount and currency", () => {
		expect(readReplayParams(`?${launch}&amount=2500000&currency=eur&lang=en&device=mobile`)).toEqual({
			game: "g-1",
			version: "2",
			mode: "blue",
			event: "55",
			amount: 2_500_000,
			currency: "EUR"
		});
	});

	it("keeps working when amount and currency are missing or invalid", () => {
		for (const extra of ["", "&amount=abc&currency=1", "&amount=-5&currency=EURO", "&amount=1.5", "&amount=0"]) {
			expect(readReplayParams(`?${launch}${extra}`)).toMatchObject({
				amount: DEFAULT_REPLAY_AMOUNT,
				currency: DEFAULT_REPLAY_CURRENCY
			});
		}
	});

	it("is still a replay when a required coordinate is missing, so it errors instead of falling back to play", () => {
		expect(readReplayParams("?replay=true")).toMatchObject({ game: "", version: "", mode: "", event: "" });
	});
});

describe("replayParamsFor", () => {
	const round = { simId: 42, colour: "green", stake: "2.50" } as const;

	it("names the round by its simulation id, colour and stake", () => {
		expect(replayParamsFor(round, "EUR", "/")).toEqual({
			game: "dice-magic",
			version: "1",
			mode: "green",
			event: "42",
			amount: 2_500_000,
			currency: "EUR"
		});
	});

	it("takes the game and version from the path Stake hosts the game under", () => {
		expect(replayParamsFor(round, "USD", "/01996148-eecf/3/index.html")).toMatchObject({
			game: "01996148-eecf",
			version: "3"
		});
	});

	it("is null when the round has nothing to name (no simulation id, colour or stake)", () => {
		expect(replayParamsFor({ ...round, simId: undefined }, "USD", "/")).toBeNull();
		expect(replayParamsFor({ ...round, colour: undefined }, "USD", "/")).toBeNull();
		expect(replayParamsFor({ ...round, stake: undefined }, "USD", "/")).toBeNull();
	});

	it("keeps a simulation id of 0", () => {
		expect(replayParamsFor({ ...round, simId: 0 }, "USD", "/")?.event).toBe("0");
	});
});
