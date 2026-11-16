import { expect, test } from "@playwright/test";

import { waitForBetting } from "./helpers";

test("the app mounts", async ({ page }) => {
	await page.goto("/");
	await expect(page.locator("#root")).toBeAttached();
});

// The template ships no assets, so the loading screen is gone almost at once; a game with real assets can
// assert the progress bar is visible first.
test("the loading screen gives way to the game", async ({ page }) => {
	await page.goto("/");
	await expect(page.getByRole("button", { name: "Bet", exact: true })).toBeVisible();
	await expect(page.getByRole("progressbar", { name: "Loading" })).not.toBeVisible();
	await expect(page.locator("canvas[aria-hidden='true']")).toBeVisible(); // the 3D arena
});

test("rounds run on the server's clock: betting counts down, the dice roll, results show, the next round opens", async ({
	page
}) => {
	test.setTimeout(120_000);
	await page.goto("/");
	await waitForBetting(page, 1);
	const first = await page.getByText(/^Round \d+$/).textContent();

	// Nobody has to press anything for the round to move on: betting closes, the dice roll, results appear.
	await expect(page.getByText("The dice are rolling…")).toBeVisible({ timeout: 30_000 });
	await expect(page.getByRole("table", { name: "Scores" })).toBeVisible({ timeout: 30_000 });
	await expect(page.getByText(/Winner: |No winner/)).toBeVisible();

	// Then the next round opens for betting.
	await expect(page.getByRole("timer")).toBeVisible({ timeout: 30_000 });
	await expect(page.getByText(/^Round \d+$/)).not.toHaveText(first as string);
});

test("the bet button stays off until a colour is picked", async ({ page }) => {
	await page.goto("/");
	await waitForBetting(page, 2);
	const bet = page.getByRole("button", { name: "Bet", exact: true });
	await expect(bet).toBeDisabled();

	await page.getByRole("button", { name: "blue", exact: true }).click();
	await expect(bet).toBeEnabled();
});
