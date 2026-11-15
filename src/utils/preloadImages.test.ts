import { afterEach, expect, it, vi } from "vitest";

import { preloadImages } from "./preloadImages";

afterEach(() => {
	vi.unstubAllGlobals();
});

it("resolves at once, reporting full progress, when there is nothing to load", async () => {
	const onProgress = vi.fn();

	await preloadImages([], onProgress);

	expect(onProgress).toHaveBeenCalledExactlyOnceWith(1);
});

it("reports progress as each image decodes, and a broken image does not block the rest", async () => {
	class FakeImage {
		src = "";
		decode = () => (this.src.includes("broken") ? Promise.reject(new Error("404")) : Promise.resolve());
	}
	vi.stubGlobal("Image", FakeImage);
	const onProgress = vi.fn();

	await preloadImages(["a.png", "broken.png"], onProgress);

	expect(onProgress).toHaveBeenLastCalledWith(1);
	expect(onProgress).toHaveBeenCalledTimes(2);
});
