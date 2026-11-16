import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllEnvs());

const load = async () => {
	vi.resetModules();
	return import("./config");
};

describe("GAME_MODE", () => {
	it("defaults to single", async () => {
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
