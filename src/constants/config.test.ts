import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GAME_ID } from "./config";

const MODE_KEY = `${GAME_ID}.mode`;

beforeEach(() => {
	localStorage.clear();
	window.history.pushState({}, "", "/");
});
afterEach(() => vi.unstubAllEnvs());

const load = async () => {
	vi.resetModules();
	return import("./config");
};

describe("GAME_MODE default", () => {
	it("is single", async () => {
		expect((await load()).GAME_MODE).toBe("single");
	});

	it("accepts multi", async () => {
		vi.stubEnv("VITE_GAME_MODE", "multi");
		expect((await load()).GAME_MODE).toBe("multi");
	});

	it("refuses anything else", async () => {
		vi.stubEnv("VITE_GAME_MODE", "solo");
		await expect(load()).rejects.toThrow(/single.*multi/);
	});
});

describe("the mode switch (VITE_MODE_TOGGLE)", () => {
	it("is off by default, and then the URL and storage cannot change the mode", async () => {
		localStorage.setItem(MODE_KEY, "multi");
		window.history.pushState({}, "", "/?mode=multi");

		const config = await load();

		expect(config.MODE_TOGGLE).toBe(false);
		expect(config.GAME_MODE).toBe("single");
	});

	describe("when on", () => {
		beforeEach(() => vi.stubEnv("VITE_MODE_TOGGLE", "true"));

		it("uses the default until the player picks", async () => {
			expect((await load()).GAME_MODE).toBe("single");
		});

		it("follows the remembered choice", async () => {
			localStorage.setItem(MODE_KEY, "multi");
			expect((await load()).GAME_MODE).toBe("multi");
		});

		it("lets ?mode= win over the remembered choice", async () => {
			localStorage.setItem(MODE_KEY, "multi");
			window.history.pushState({}, "", "/?mode=single");
			expect((await load()).GAME_MODE).toBe("single");
		});

		it("ignores a value that is not a mode", async () => {
			localStorage.setItem(MODE_KEY, "solo");
			window.history.pushState({}, "", "/?mode=nope");
			expect((await load()).GAME_MODE).toBe("single");
		});
	});
});
