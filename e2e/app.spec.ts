import { expect, test } from "@playwright/test";

import { placeBet } from "./helpers";

test("the app mounts", async ({ page }) => {
	await page.goto("/");
	await expect(page.locator("#root")).toBeAttached();
});

// The template ships no assets, so the loading screen is gone almost at once; a game with real assets can
// assert the progress bar is visible first.
test("the loading screen gives way to the game", async ({ page }) => {
	await page.goto("/");
	await expect(page.getByRole("button", { name: "Place a bet", exact: true })).toBeVisible();
	await expect(page.getByRole("progressbar", { name: "Loading" })).not.toBeVisible();
	await expect(page.locator("canvas[aria-hidden='true']")).toBeVisible(); // the 3D arena
	await expect(page.getByText("Pick a colour and place your bet")).toBeVisible();
});

test("the bet button stays off until a colour is picked", async ({ page }) => {
	await page.goto("/");
	const bet = page.getByRole("button", { name: "Place a bet", exact: true });
	await expect(bet).toBeDisabled();

	await page.getByRole("button", { name: "blue", exact: true }).click();
	await expect(bet).toBeEnabled();
});

test("a bet plays out on its own: the order is announced, the dice roll, results show, then betting reopens", async ({
	page
}) => {
	test.setTimeout(60_000);
	await page.goto("/");
	await placeBet(page, "blue");

	await expect(page.getByText("Throwing order")).toBeVisible();
	await expect(page.getByText("The dice are rolling…")).toBeVisible({ timeout: 15_000 });
	await expect(page.getByRole("table", { name: "Scores" })).toBeVisible({ timeout: 30_000 });
	await expect(page.getByRole("status")).toBeVisible();

	// The round has been settled: the colour is still picked, so the next bet can go straight in.
	await expect(page.getByRole("button", { name: "Place a bet", exact: true })).toBeEnabled();
});

// The Stake build: VITE_MODE_TOGGLE is unset, so there is no switch and a ?mode= link cannot change the game.
test("the mode switch is absent without VITE_MODE_TOGGLE, and ?mode= is ignored", async ({ page }) => {
	await page.goto("/?mode=multi");
	await expect(page.getByRole("button", { name: "Place a bet", exact: true })).toBeVisible();
	await expect(page.getByRole("group", { name: "Game mode" })).toHaveCount(0);
	await expect(page.getByText("Pick a colour and place your bet")).toBeVisible(); // single player, not a countdown
});
