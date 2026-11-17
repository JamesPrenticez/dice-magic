import { expect, test } from "@playwright/test";

import { settledBalance } from "../helpers";

const modeButton = (page: import("@playwright/test").Page, name: string) =>
	page.getByRole("group", { name: "Game mode" }).getByRole("button", { name });

test("the switch moves between single player and multiplayer, keeping one wallet and the player's choice", async ({
	page
}) => {
	test.setTimeout(90_000);
	await page.goto("/");
	await expect(modeButton(page, "Single player")).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByText("Pick a colour and place your bet")).toBeVisible();
	const wallet = await settledBalance(page);

	await modeButton(page, "Multiplayer").click();
	await expect(modeButton(page, "Multiplayer")).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByText(/Round \d+ — betting closes in \d+s|The dice are rolling|Throwing order/)).toBeVisible({
		timeout: 40_000
	});
	expect(await settledBalance(page)).toBe(wallet);

	// The choice is remembered across a plain reload...
	await page.goto("/");
	await expect(modeButton(page, "Multiplayer")).toHaveAttribute("aria-pressed", "true");

	// ...and the other way round.
	await modeButton(page, "Single player").click();
	await expect(modeButton(page, "Single player")).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByText("Pick a colour and place your bet")).toBeVisible();
});

test("a ?mode= link opens straight into that mode", async ({ page }) => {
	await page.goto("/?mode=multi");
	await expect(modeButton(page, "Multiplayer")).toHaveAttribute("aria-pressed", "true");
});
