import { expect, test } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });

test("the tutorial walks the arena, the knock-out, the score and the colour pick, then Play opens the game", async ({
	page
}) => {
	await page.goto("/");

	await expect(page.getByText("This is the arena")).toBeVisible();
	await expect(page.locator("canvas").last()).toBeVisible(); // the 3D board is behind the card

	await page.getByRole("button", { name: "Next" }).click();
	await expect(page.getByText("Fall off and you're out")).toBeVisible();

	await page.getByRole("button", { name: "Next" }).click();
	await expect(page.getByText("Roll − distance = score")).toBeVisible();
	await expect(page.getByRole("list", { name: "Scores" }).getByText("20 − 12 cm = 8")).toBeVisible({ timeout: 10_000 });

	await page.getByRole("button", { name: "Next" }).click();
	await expect(page.getByText("Pick a colour")).toBeVisible();

	await page.getByRole("button", { name: "Play" }).click();
	await expect(page.getByRole("button", { name: "Place a bet", exact: true })).toBeVisible();
	await expect(page.getByRole("list", { name: "Scores" })).toBeHidden(); // the demo is gone
});

test("Don't show again skips the tutorial on the next visit", async ({ page }) => {
	await page.goto("/");
	await page.getByLabel("Don't show again").check();
	await page.reload();

	await expect(page.getByRole("button", { name: "Place a bet", exact: true })).toBeVisible();
});
