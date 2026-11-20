import { act, renderHook } from "@testing-library/react";
import type { Application } from "pixi.js";
import { beforeEach, expect, it, vi } from "vitest";

import { useGameStore } from "@stores/gameStore";

import { useGameBootstrap } from "./useGameBootstrap";

vi.mock("@api", () => ({ initSession: () => new Promise(() => {}) }));
vi.mock("@utils/loadAssets", () => ({ loadBootAssets: () => Promise.resolve({}) }));

beforeEach(() => {
	useGameStore.setState({ phase: "loading", skipTutorial: false });
});

/** A fake <Application> whose ticker fires addOnce callbacks synchronously. */
function fakeApp(): Application {
	return { ticker: { addOnce: (fn: () => void) => fn() } } as unknown as Application;
}

it("does not advance while only the frame has rendered", () => {
	const { result, unmount } = renderHook(() => useGameBootstrap());

	act(() => {
		result.current.onInit(fakeApp());
	});

	expect(useGameStore.getState().phase).toBe("loading");
	unmount(); // the mocked asset load resolves after this test; don't let it set state outside act
});

it("does not advance while only the asset load has resolved", async () => {
	renderHook(() => useGameBootstrap());

	await act(async () => {
		await Promise.resolve();
		await Promise.resolve();
	});

	expect(useGameStore.getState().phase).toBe("loading");
});

it("advances to the tutorial once both the asset load and a frame are ready", async () => {
	const { result } = renderHook(() => useGameBootstrap());

	act(() => {
		result.current.onInit(fakeApp());
	});
	expect(useGameStore.getState().phase).toBe("loading");

	await act(async () => {
		await Promise.resolve();
		await Promise.resolve();
	});

	expect(useGameStore.getState().phase).toBe("tutorial");
});

it("goes straight to game when the tutorial is skipped", async () => {
	useGameStore.setState({ skipTutorial: true });
	const { result } = renderHook(() => useGameBootstrap());

	act(() => {
		result.current.onInit(fakeApp());
	});
	expect(useGameStore.getState().phase).toBe("loading");

	await act(async () => {
		await Promise.resolve();
		await Promise.resolve();
	});

	expect(useGameStore.getState().phase).toBe("game");
});
