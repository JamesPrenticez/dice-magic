import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { ModeSwitch } from "./ModeSwitch";

const config = vi.hoisted(() => ({ GAME_MODE: "single" }));
vi.mock("@constants/config", async importOriginal => ({
	...(await importOriginal<typeof import("@constants/config")>()),
	MODE_TOGGLE: true,
	get GAME_MODE() {
		return config.GAME_MODE;
	}
}));

const assign = vi.fn();
beforeEach(() => {
	assign.mockReset();
	localStorage.clear();
	vi.stubGlobal("location", { href: "http://localhost/", search: "", assign });
});

it("marks the current mode", () => {
	render(<ModeSwitch />);
	expect(screen.getByRole("button", { name: "Single player" })).toHaveAttribute("aria-pressed", "true");
	expect(screen.getByRole("button", { name: "Multiplayer" })).toHaveAttribute("aria-pressed", "false");
});

it("remembers the other mode and reloads into it", () => {
	render(<ModeSwitch />);
	fireEvent.click(screen.getByRole("button", { name: "Multiplayer" }));

	expect(localStorage.getItem("dice-magic.mode")).toBe("multi");
	expect(String(assign.mock.calls[0][0])).toBe("http://localhost/?mode=multi");
});

it("does nothing when the current mode is picked again", () => {
	render(<ModeSwitch />);
	fireEvent.click(screen.getByRole("button", { name: "Single player" }));
	expect(assign).not.toHaveBeenCalled();
});
