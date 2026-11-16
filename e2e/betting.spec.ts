import { expect, test } from "@playwright/test";

import { balance, forceWinner, settledBalance, waitForBetting } from "./helpers";

// Rounds are global and the forced winner is server-wide, so these must not run alongside each other.
test.describe.configure({ mode: "serial" });
test.setTimeout(120_000);

test.afterEach(async ({ page }) => {
	await forceWinner(page);
});

test("a winning bet takes the stake, then pays the server's payout when the round settles", async ({ page }) => {
	await forceWinner(page, "red");
	await page.goto("/");
	await waitForBetting(page);
	const before = await settledBalance(page);

	await page.getByRole("button", { name: "red", exact: true }).click();
	const placed = page.waitForResponse(r => r.url().endsWith("/api/game/play") && r.request().method() === "POST");
	await page.getByRole("button", { name: "Bet", exact: true }).click();

	// The server confirms the bet and quotes what it pays — the client holds no odds.
	const { message } = await (await placed).json();
	expect(message.bet).toMatchObject({ colour: "red", stake: "1.00", status: "open", potentialPayout: "3.80" });
	await expect(page.getByText(/Your bet: \$1\.00 on/)).toContainText("pays $3.80");
	await expect.poll(() => balance(page)).toBeCloseTo(before - 1, 2);

	// Betting closes with the countdown: no more changes while the dice roll.
	await expect(page.getByText("The dice are rolling…")).toBeVisible({ timeout: 30_000 });
	await expect(page.getByRole("button", { name: "Bet", exact: true })).toBeDisabled();

	// Results: the forced winner, the scoreboard, and the payout paid into the balance.
	await expect(page.getByText("Winner: red")).toBeVisible({ timeout: 30_000 });
	await expect(page.getByRole("status")).toHaveText("You won $3.80");
	const scores = page.getByRole("table", { name: "Scores" });
	await expect(scores.getByRole("row")).toHaveCount(5);
	await expect(scores.getByRole("row", { name: /red/ })).toContainText("★");
	await expect.poll(() => balance(page), { timeout: 15_000 }).toBeCloseTo(before - 1 + 3.8, 2);
});

test("a losing bet pays nothing", async ({ page }) => {
	await forceWinner(page, "green");
	await page.goto("/");
	await waitForBetting(page);
	const before = await settledBalance(page);

	await page.getByRole("button", { name: "purple", exact: true }).click();
	await page.getByRole("button", { name: "Bet", exact: true }).click();
	await expect(page.getByText(/Your bet/)).toBeVisible();

	await expect(page.getByText("Winner: green")).toBeVisible({ timeout: 45_000 });
	await expect(page.getByRole("status")).toHaveText("No win");
	await expect.poll(() => balance(page), { timeout: 15_000 }).toBeCloseTo(before - 1, 2);
});

test("changing colour before betting closes replaces the bet instead of adding a second", async ({ page }) => {
	await page.goto("/");
	await waitForBetting(page, 6);
	const before = await settledBalance(page);

	await page.getByRole("button", { name: "red", exact: true }).click();
	await page.getByRole("button", { name: "Bet", exact: true }).click();
	await expect(page.getByText(/Your bet: \$1\.00 on/)).toContainText("red");

	await page.getByRole("button", { name: "blue", exact: true }).click();
	await page.getByRole("button", { name: "Bet", exact: true }).click();
	await expect(page.getByText(/Your bet: \$1\.00 on/)).toContainText("blue");

	// Only the latest stake is held: one dollar, not two.
	await expect.poll(() => balance(page)).toBeCloseTo(before - 1, 2);
});

test("reloading mid-round resumes the same round with the bet intact", async ({ page }) => {
	await page.goto("/");
	await waitForBetting(page);
	await page.getByRole("button", { name: "green", exact: true }).click();
	await page.getByRole("button", { name: "Bet", exact: true }).click();
	await expect(page.getByText(/Your bet/)).toBeVisible();
	const round = await page.getByText(/^Round \d+$/).textContent();

	await expect(page.getByText("The dice are rolling…")).toBeVisible({ timeout: 30_000 });
	await page.reload();

	// Straight back into the same round, still rolling, still holding the player's bet.
	await expect(page.getByText(round as string)).toBeVisible({ timeout: 30_000 });
	await expect(page.getByText(/Your bet: \$1\.00 on/)).toContainText("green");
	await expect(page.getByRole("table", { name: "Scores" })).toBeVisible({ timeout: 30_000 });
});
