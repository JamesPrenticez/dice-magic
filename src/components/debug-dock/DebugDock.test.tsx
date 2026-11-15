import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { DebugDock } from "./DebugDock";

const controller = vi.hoisted(() => ({
	forceMultiplier: vi.fn(),
	resetDevBalance: vi.fn(),
	resetDevSession: vi.fn()
}));
vi.mock("@components/system/debugController", () => controller);

beforeEach(() => {
	vi.resetAllMocks();
	controller.forceMultiplier.mockResolvedValue(undefined);
	controller.resetDevBalance.mockResolvedValue(undefined);
	controller.resetDevSession.mockResolvedValue(undefined);
});

it("forces the typed multiplier and says so", async () => {
	render(<DebugDock />);

	fireEvent.change(screen.getByLabelText("Force multiplier"), { target: { value: "10.00" } });
	fireEvent.click(screen.getByRole("button", { name: "Force" }));

	expect(controller.forceMultiplier).toHaveBeenCalledWith("10.00");
	expect(await screen.findByText("forcing ×10.00")).toBeInTheDocument();
});

it("shows the server's complaint when an action fails", async () => {
	controller.resetDevBalance.mockRejectedValue(new Error("debug_disabled"));
	render(<DebugDock />);

	fireEvent.click(screen.getByRole("button", { name: "Reset balance" }));

	await waitFor(() => expect(screen.getByText("debug_disabled")).toBeInTheDocument());
});

it("resets the session from its button", async () => {
	render(<DebugDock />);

	fireEvent.click(screen.getByRole("button", { name: "Reset session" }));

	expect(controller.resetDevSession).toHaveBeenCalledOnce();
	expect(await screen.findByText("session reset")).toBeInTheDocument();
});
