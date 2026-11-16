import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { useRoundStore } from "@stores/roundStore";

import { useServerNow } from "./useServerNow";

afterEach(() => {
	vi.restoreAllMocks();
	useRoundStore.setState({ clockOffset: 0 });
});

it("is local time plus the offset to the server's clock", () => {
	vi.spyOn(Date, "now").mockReturnValue(10_000);
	useRoundStore.setState({ clockOffset: 2_500 });

	const { result } = renderHook(() => useServerNow());

	expect(result.current).toBe(12_500);
});

it("moves on as time passes", async () => {
	const now = vi.spyOn(Date, "now").mockReturnValue(1_000);
	const { result } = renderHook(() => useServerNow(10));
	expect(result.current).toBe(1_000);

	now.mockReturnValue(1_500);
	await waitFor(() => expect(result.current).toBe(1_500));
});

it("follows a corrected offset", () => {
	vi.spyOn(Date, "now").mockReturnValue(1_000);
	const { result } = renderHook(() => useServerNow());

	act(() => useRoundStore.setState({ clockOffset: -400 }));

	expect(result.current).toBe(600);
});
