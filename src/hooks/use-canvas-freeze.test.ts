import { renderHook } from "@testing-library/react";
import type { Application } from "pixi.js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { pixiAppRef, useCanvasFreeze } from "./use-canvas-freeze";

const app = { render: vi.fn(), ticker: { add: vi.fn(), remove: vi.fn() } };

beforeEach(() => {
	pixiAppRef.current = app as unknown as Application;
});

afterEach(() => {
	pixiAppRef.current = null;
	vi.clearAllMocks();
});

it("stops the Pixi render while active and resumes it on unmount", () => {
	const { unmount } = renderHook(() => useCanvasFreeze(true));
	expect(app.ticker.remove).toHaveBeenCalledWith(app.render, app);

	unmount();
	expect(app.ticker.add).toHaveBeenCalledOnce();
});

it("only resumes rendering once the last of several stacked overlays closes", () => {
	const first = renderHook(() => useCanvasFreeze(true));
	const second = renderHook(() => useCanvasFreeze(true));
	expect(app.ticker.remove).toHaveBeenCalledOnce();

	first.unmount();
	expect(app.ticker.add).not.toHaveBeenCalled();

	second.unmount();
	expect(app.ticker.add).toHaveBeenCalledOnce();
});

it("does nothing while inactive, or before the app exists", () => {
	renderHook(() => useCanvasFreeze(false));
	pixiAppRef.current = null;
	renderHook(() => useCanvasFreeze(true));

	expect(app.ticker.remove).not.toHaveBeenCalled();
});
