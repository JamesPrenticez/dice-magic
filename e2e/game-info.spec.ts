import { expect, test } from "@playwright/test";

async function openGameInfo(page: import("@playwright/test").Page) {
	await page.goto("/");
	await page.getByRole("button", { name: "Menu", exact: true }).click();
	await page.getByRole("menuitem", { name: "Game info" }).click();
	return page.getByRole("dialog", { name: "Game info" });
}

test("the menu opens the game info with the rules, payouts, RTP, max win and disclaimer", async ({ page }) => {
	const info = await openGameInfo(page);

	await expect(info).toBeVisible();
	await expect(info.getByRole("region", { name: "How to play" })).toContainText("Four D20 dice");
	await expect(info.getByRole("table").getByRole("row")).toHaveCount(6);
	await expect(info.getByRole("table")).toContainText("3.22x");
	await expect(info.getByRole("region", { name: "RTP and max win" })).toContainText("RTP: 96.30%");
	await expect(info.getByRole("region", { name: "RTP and max win" })).toContainText("Max win: 50.00x");

	await info.getByRole("region", { name: "General disclaimer" }).scrollIntoViewIfNeeded();
	await expect(info.getByRole("region", { name: "General disclaimer" })).toContainText(
		"Malfunction voids all wins and plays"
	);
});

test("closing the game info returns to the game, by the close button or Escape", async ({ page }) => {
	const info = await openGameInfo(page);
	await info.getByRole("button", { name: "Close" }).click();
	await expect(info).toHaveCount(0);
	await expect(page.getByRole("button", { name: "Place a bet", exact: true })).toBeVisible();

	await page.getByRole("button", { name: "Menu", exact: true }).click();
	await page.getByRole("menuitem", { name: "Game info" }).click();
	await expect(info).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(info).toHaveCount(0);
});
