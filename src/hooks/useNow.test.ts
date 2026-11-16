import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useNow } from "./useNow";

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(10_000);
});
afterEach(() => vi.useRealTimers());

it("returns the local clock and re-reads it on the interval", () => {
	const { result } = renderHook(() => useNow(250));
	expect(result.current).toBe(10_000);

	act(() => vi.advanceTimersByTime(250));
	expect(result.current).toBe(10_250);
});

it("stops ticking after unmount", () => {
	const { unmount } = renderHook(() => useNow(250));
	unmount();
	expect(vi.getTimerCount()).toBe(0);
});
