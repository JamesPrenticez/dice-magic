import { beforeEach, expect, it } from "vitest";

import { toWireStart, useBetStore } from "./betStore";

beforeEach(() => {
	useBetStore.setState({ chip: 100 });
});

it("starts at a $1.00 stake", () => {
	expect(useBetStore.getState().chip).toBe(100);
});

it("setChip changes the stake", () => {
	useBetStore.getState().setChip(500);
	expect(useBetStore.getState().chip).toBe(500);
});

it("toWireStart emits the stake as a decimal string", () => {
	expect(toWireStart({ chip: 1050 })).toEqual({ stake: "10.50" });
	expect(toWireStart({ chip: 10 })).toEqual({ stake: "0.10" });
});
