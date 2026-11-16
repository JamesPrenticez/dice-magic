import { beforeEach, expect, it } from "vitest";

import { toWireStart, useBetStore } from "./betStore";

beforeEach(() => {
	useBetStore.setState({ chip: 100, colour: null });
});

it("starts at a $1.00 stake with no colour picked", () => {
	expect(useBetStore.getState().chip).toBe(100);
	expect(useBetStore.getState().colour).toBeNull();
});

it("setChip changes the stake", () => {
	useBetStore.getState().setChip(500);
	expect(useBetStore.getState().chip).toBe(500);
});

it("setColour picks a colour, and null clears it", () => {
	useBetStore.getState().setColour("blue");
	expect(useBetStore.getState().colour).toBe("blue");
	useBetStore.getState().setColour(null);
	expect(useBetStore.getState().colour).toBeNull();
});

it("toWireStart emits the stake as a decimal string with the colour", () => {
	expect(toWireStart({ chip: 1050, colour: "red" })).toEqual({ stake: "10.50", colour: "red" });
	expect(toWireStart({ chip: 10, colour: "purple" })).toEqual({ stake: "0.10", colour: "purple" });
});

it("toWireStart is null until a colour is picked", () => {
	expect(toWireStart({ chip: 100, colour: null })).toBeNull();
});
