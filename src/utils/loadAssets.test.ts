import { Assets, Cache, type Texture } from "pixi.js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { cachedTextures, loadBootAssets } from "./loadAssets";

const parts = vi.hoisted(() => ({
	preloadImages: vi.fn((_urls: string[], report: (f: number) => void) => (report(1), Promise.resolve())),
	preloadSounds: vi.fn((report: (f: number) => void) => (report(1), Promise.resolve()))
}));
vi.mock("./preloadImages", () => ({ preloadImages: parts.preloadImages }));
vi.mock("./sound", () => ({ preloadSounds: parts.preloadSounds, SOUND_COUNT: 3 }));
vi.mock("@constants/manifest", () => ({ PIXI_ASSETS: ["a.png"], DOM_IMAGE_URLS: ["b.png"], FONTS: ["1em X"] }));

beforeEach(() => {
	vi.spyOn(Assets, "load").mockImplementation(
		(async (_urls: unknown, report?: (fraction: number) => void) => (report?.(1), {})) as unknown as typeof Assets.load
	);
	Object.defineProperty(document, "fonts", { value: { load: vi.fn().mockResolvedValue([]) }, configurable: true });
});

afterEach(() => {
	Cache.reset();
	vi.restoreAllMocks();
});

it("loadBootAssets loads textures, DOM images, sounds and fonts, reporting progress up to 1", async () => {
	const onProgress = vi.fn();

	await loadBootAssets(onProgress);

	expect(Assets.load).toHaveBeenCalledWith(["a.png"], expect.any(Function));
	expect(parts.preloadImages).toHaveBeenCalledWith(["b.png"], expect.any(Function));
	expect(parts.preloadSounds).toHaveBeenCalled();
	expect(document.fonts.load).toHaveBeenCalledWith("1em X");
	expect(onProgress).toHaveBeenLastCalledWith(1);
});

it("returns undefined until every url is cached", () => {
	Cache.set("a.png", {} as Texture);

	expect(cachedTextures(["a.png", "b.png"])).toBeUndefined();
});

it("keys the cached textures by url", () => {
	const a = {} as Texture;
	const b = {} as Texture;
	Cache.set("a.png", a);
	Cache.set("b.png", b);

	const textures = cachedTextures(["a.png", "b.png"]);

	expect(textures?.["a.png"]).toBe(a);
	expect(textures?.["b.png"]).toBe(b);
	expect(Assets.cache.has("a.png")).toBe(true);
});
