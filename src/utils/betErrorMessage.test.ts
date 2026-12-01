import { describe, expect, it } from "vitest";

import { ApiError } from "@api";

import { betErrorMessage } from "./betErrorMessage";

describe("betErrorMessage", () => {
	it.each([
		["ERR_IPB", 400, "Insufficient funds"],
		["ERR_GLE", 400, "Bet limit reached"],
		["ERR_ACT", 429, "Too many requests, try again shortly"],
		["ERR_GEN", 500, "Server problem, try again"]
	])("says what %s means", (code, status, message) => {
		expect(betErrorMessage(new ApiError(status, code, "x"))).toBe(message);
	});

	it("reads a 423, which has no ERR_* body, as bets paused", () => {
		expect(betErrorMessage(new ApiError(423, "unknown", "Locked"))).toBe("Betting is paused, try again later");
	});

	it("falls back for anything else", () => {
		expect(betErrorMessage(new Error("boom"))).toBe("Could not place bet, try again");
	});
});
