import { expect, test } from "@playwright/test";

// Joining mid-round is normal, so wait for the next betting window — and one with time left to bet in.
const OPEN_WINDOW = /Round \d+ — betting closes in ([5-9]|10)s/;
const NEXT_WINDOW = { timeout: 40_000 };

const betButton = (page: import("@playwright/test").Page) =>
	page.getByRole("button", { name: "Place a bet", exact: true });

test("the shared round opens for betting with a countdown", async ({ page }) => {
	test.setTimeout(60_000);
	await page.goto("/");
	await expect(page.getByText(OPEN_WINDOW)).toBeVisible(NEXT_WINDOW);

	await page.getByRole("button", { name: "blue", exact: true }).click();
	await expect(betButton(page)).toBeEnabled();
});

test("a bettor and a spectator watch the same round; only the bettor gets a result", async ({ browser }) => {
	test.setTimeout(120_000);
	const bettor = await (await browser.newContext()).newPage();
	const spectator = await (await browser.newContext()).newPage();
	await Promise.all([bettor.goto("/"), spectator.goto("/")]);
	await expect(bettor.getByText(OPEN_WINDOW)).toBeVisible(NEXT_WINDOW);
	await expect(spectator.getByText(OPEN_WINDOW)).toBeVisible(NEXT_WINDOW);

	await bettor.getByRole("button", { name: "red", exact: true }).click();
	await betButton(bettor).click();
	await expect(bettor.getByText(/Your bet: .* on/)).toBeVisible();

	// Betting closes on the server's timer: both players see the dice, but only the bettor has a bet.
	await expect(spectator.getByText("You are watching this round")).toBeVisible({ timeout: 30_000 });
	await expect(bettor.getByText(/Your bet: .* on/)).toBeVisible();
	await expect(betButton(bettor)).toBeDisabled();

	await expect(spectator.getByRole("table", { name: "Scores" })).toBeVisible({ timeout: 45_000 });
	await expect(bettor.getByRole("table", { name: "Scores" })).toBeVisible();
	await expect(bettor.getByRole("status")).toBeVisible();
	await expect(spectator.getByRole("status")).not.toBeVisible();

	// The next round opens for betting again.
	await expect(bettor.getByText(/betting closes in/)).toBeVisible({ timeout: 30_000 });
});
