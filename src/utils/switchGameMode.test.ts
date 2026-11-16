import { expect, it, vi } from "vitest";

it("does nothing when the mode switch is off", async () => {
	const assign = vi.fn();
	vi.stubGlobal("location", { href: "http://localhost/", search: "", assign });
	const { switchGameMode } = await import("./switchGameMode");

	switchGameMode("multi");

	expect(assign).not.toHaveBeenCalled();
	expect(localStorage.getItem("dice-magic.mode")).toBeNull();
});
