import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { DebugDock } from "./DebugDock";

const controller = vi.hoisted(() => ({
	addDevFunds: vi.fn(),
	forceWinner: vi.fn(),
	resetDevBalance: vi.fn(),
	resetDevSession: vi.fn()
}));
vi.mock("@components/system/debugController", () => controller);

beforeEach(() => {
	vi.resetAllMocks();
	controller.addDevFunds.mockResolvedValue(undefined);
	controller.forceWinner.mockResolvedValue(undefined);
	controller.resetDevBalance.mockResolvedValue(undefined);
	controller.resetDevSession.mockResolvedValue(undefined);
});

const openMenu = () => {
	render(<DebugDock onHideUi={vi.fn()} />);
	fireEvent.click(screen.getByRole("button", { name: "Debug" }));
};

it("starts closed, out of the way of the HUD, and opens and closes from its button", () => {
	render(<DebugDock onHideUi={vi.fn()} />);
	const toggle = screen.getByRole("button", { name: "Debug" });
	expect(toggle).toHaveAttribute("aria-expanded", "false");
	expect(screen.queryByRole("group", { name: "Debug menu" })).not.toBeInTheDocument();

	fireEvent.click(toggle);
	expect(toggle).toHaveAttribute("aria-expanded", "true");
	expect(screen.getByRole("group", { name: "Debug menu" })).toBeInTheDocument();

	fireEvent.click(toggle);
	expect(screen.queryByRole("group", { name: "Debug menu" })).not.toBeInTheDocument();
});

it("adds the default $100.00 to the wallet and says so", async () => {
	openMenu();

	fireEvent.click(screen.getByRole("button", { name: "Add funds" }));

	expect(controller.addDevFunds).toHaveBeenCalledWith("100.00");
	expect(await screen.findByText("added 100.00")).toBeInTheDocument();
});

it("adds the typed amount", async () => {
	openMenu();

	fireEvent.change(screen.getByLabelText("Add funds"), { target: { value: "2500.50" } });
	fireEvent.click(screen.getByRole("button", { name: "Add funds" }));

	expect(controller.addDevFunds).toHaveBeenCalledWith("2500.50");
	expect(await screen.findByText("added 2500.50")).toBeInTheDocument();
});

it("shows the server's complaint when the amount is refused", async () => {
	controller.addDevFunds.mockRejectedValue(new Error("amount must be a decimal string above 0"));
	openMenu();

	fireEvent.click(screen.getByRole("button", { name: "Add funds" }));

	expect(await screen.findByText("amount must be a decimal string above 0")).toBeInTheDocument();
});

it("forces the typed winner and says so", async () => {
	openMenu();

	fireEvent.change(screen.getByLabelText("Force winner"), { target: { value: "purple" } });
	fireEvent.click(screen.getByRole("button", { name: "Force" }));

	expect(controller.forceWinner).toHaveBeenCalledWith("purple");
	expect(await screen.findByText("forcing purple")).toBeInTheDocument();
});

it("clears the pin when the field is empty", async () => {
	openMenu();

	fireEvent.click(screen.getByRole("button", { name: "Force" }));

	expect(controller.forceWinner).toHaveBeenCalledWith("");
	expect(await screen.findByText("unforced")).toBeInTheDocument();
});

it("shows the server's complaint when an action fails", async () => {
	controller.resetDevBalance.mockRejectedValue(new Error("debug_disabled"));
	openMenu();

	fireEvent.click(screen.getByRole("button", { name: "Reset balance" }));

	await waitFor(() => expect(screen.getByText("debug_disabled")).toBeInTheDocument());
});

it("resets the session from its button", async () => {
	openMenu();

	fireEvent.click(screen.getByRole("button", { name: "Reset session" }));

	expect(controller.resetDevSession).toHaveBeenCalledOnce();
	expect(await screen.findByText("session reset")).toBeInTheDocument();
});
