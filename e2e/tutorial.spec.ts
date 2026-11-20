import { expect, test } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });

test("the tutorial explains the score, the colour pick, then Play opens the game", async ({ page }) => {
	await page.goto("/");

	await expect(page.getByText("Roll − distance = score")).toBeVisible();
	await expect(page.getByText("Red 8 beats blue 5")).toBeVisible({ timeout: 10_000 });

	await page.getByRole("button", { name: "Next" }).click();
	await expect(page.getByText("Pick a colour")).toBeVisible();

	await page.getByRole("button", { name: "Play" }).click();
	await expect(page.getByRole("button", { name: "Place a bet", exact: true })).toBeVisible();
});

test("Don't show again skips the tutorial on the next visit", async ({ page }) => {
	await page.goto("/");
	await page.getByLabel("Don't show again").check();
	await page.reload();

	await expect(page.getByRole("button", { name: "Place a bet", exact: true })).toBeVisible();
});
