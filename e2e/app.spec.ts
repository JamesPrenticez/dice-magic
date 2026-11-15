import { expect, test } from "@playwright/test";

test("the app mounts", async ({ page }) => {
	await page.goto("/");
	await expect(page.locator("#root")).toBeAttached();
});

// The template ships no assets, so the loading screen is gone almost at once; a game with real assets can
// assert the progress bar is visible first.
test("the loading screen gives way to the game", async ({ page }) => {
	await page.goto("/");
	await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
	await expect(page.getByRole("progressbar", { name: "Loading" })).not.toBeVisible();
	await expect(page.locator("canvas")).toBeVisible();
});

test("a round plays out in the one canvas, then shows its result and unlocks the bet", async ({ page }) => {
	await page.goto("/");
	const play = page.getByRole("button", { name: "Play", exact: true });
	await expect(play).toBeEnabled();

	await play.click();
	await expect(play).toBeDisabled();
	await expect(page.locator("canvas")).toBeVisible();

	// The result card shows the round, then closes itself after its 3s countdown.
	const result = page.getByRole("dialog", { name: "Result" });
	await expect(result).toBeVisible();
	await expect(result).not.toBeVisible({ timeout: 6000 });
	await expect(play).toBeEnabled();
});
