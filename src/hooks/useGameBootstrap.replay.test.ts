import { act, renderHook } from "@testing-library/react";
import type { Application } from "pixi.js";
import { beforeEach, expect, it, vi } from "vitest";

import { useGameStore } from "@stores/gameStore";

import { useGameBootstrap } from "./useGameBootstrap";

const initSession = vi.hoisted(() => vi.fn(() => new Promise(() => {})));
vi.mock("@api", () => ({ initSession }));
vi.mock("@utils/loadAssets", () => ({ loadBootAssets: () => Promise.resolve({}) }));
vi.mock("@utils/replay", () => ({ REPLAY: { game: "g", version: "1", mode: "red", event: "7" } }));

beforeEach(() => {
	initSession.mockClear();
	useGameStore.setState({ phase: "loading", skipTutorial: false });
});

it("makes no session call and skips the tutorial when the game is opened as a replay", async () => {
	const { result } = renderHook(() => useGameBootstrap());
	const app = { ticker: { addOnce: (fn: () => void) => fn() } } as unknown as Application;

	await act(async () => {
		result.current.onInit(app);
		await Promise.resolve();
		await Promise.resolve();
	});

	expect(initSession).not.toHaveBeenCalled();
	expect(useGameStore.getState().phase).toBe("game");
});
