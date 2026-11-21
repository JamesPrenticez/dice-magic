import { expect, test } from "@playwright/test";

import { balance, forceWinner, placeBet, settledBalance } from "./helpers";
import { WIN_PAYOUTS } from "../src/constants/rules";

/** What a dealt round pays, in money: its `payout` is micro-units. */
const won = (round: { payout: number }) => round.payout / 1_000_000;

// The forced winner is server-wide, so these must not run alongside each other.
test.describe.configure({ mode: "serial" });
test.setTimeout(90_000);

test.afterEach(async ({ page }) => {
	await forceWinner(page);
});

test("a winning bet takes the stake at once, then pays the book's payout when the round ends", async ({ page }) => {
	await forceWinner(page, "red");
	await page.goto("/");
	const before = await settledBalance(page);

	const { round } = await placeBet(page, "red");
	const win = won(round);

	// The server dealt the round and priced it at one of the game's payouts — the client holds no odds, and the HUD
	// does not spoil the result.
	expect(round).toMatchObject({ mode: "red", amount: 1_000_000, active: true });
	expect(Object.values(WIN_PAYOUTS)).toContain(round.payoutMultiplier);
	await expect(page.getByText(/Your bet: \$1\.00 on/)).not.toContainText(win.toFixed(2));
	await expect.poll(() => balance(page)).toBeCloseTo(before - 1, 2);

	// No more bets while the dice are in the air.
	await expect(page.getByText("The dice are rolling…")).toBeVisible({ timeout: 15_000 });
	await expect(page.getByRole("button", { name: "Place a bet", exact: true })).toBeDisabled();

	// Results: the forced winner, the scoreboard, and the payout paid into the balance.
	await expect(page.getByRole("status")).toBeVisible({ timeout: 30_000 });
	await expect(page.getByRole("status")).toContainText(`Winner $${win.toFixed(2)}`);
	const scores = page.getByRole("table", { name: "Scores" });
	await expect(scores.getByRole("row")).toHaveCount(5);
	await expect(scores.getByRole("row", { name: /red/ })).toContainText("★");
	await expect.poll(() => balance(page), { timeout: 15_000 }).toBeCloseTo(before - 1 + win, 2);
});

test("a losing bet pays nothing", async ({ page }) => {
	await forceWinner(page, "green");
	await page.goto("/");
	const before = await settledBalance(page);

	const { round } = await placeBet(page, "purple");
	expect(round).toMatchObject({ mode: "purple", payoutMultiplier: 0, active: false });

	await expect(page.getByRole("status")).toBeVisible({ timeout: 45_000 });
	await expect(page.getByRole("status")).toHaveText("No win");
	await expect.poll(() => balance(page), { timeout: 15_000 }).toBeCloseTo(before - 1, 2);
});

test("a second bet goes in once the first round has played out", async ({ page }) => {
	await forceWinner(page, "red");
	await page.goto("/");
	const before = await settledBalance(page);

	const first = won((await placeBet(page, "red")).round);
	await expect(page.getByRole("status")).toBeVisible({ timeout: 45_000 });
	await expect(page.getByRole("button", { name: "Place a bet", exact: true })).toBeEnabled({ timeout: 15_000 });

	const second = won((await placeBet(page, "red")).round);
	await expect(page.getByText("The dice are rolling…")).toBeVisible({ timeout: 15_000 });
	await expect(page.getByRole("status")).toContainText(`Winner $${second.toFixed(2)}`, { timeout: 45_000 });
	await expect.poll(() => balance(page), { timeout: 15_000 }).toBeCloseTo(before - 2 + first + second, 2);
});

test("reloading mid-round resumes the round and still pays it", async ({ page }) => {
	await forceWinner(page, "red");
	await page.goto("/");
	const before = await settledBalance(page);
	const win = won((await placeBet(page, "red")).round);
	await expect(page.getByText("The dice are rolling…")).toBeVisible({ timeout: 15_000 });

	await page.reload();

	// The server still holds the unpaid win, so the replay starts again and the round is settled at its end.
	await expect(page.getByText("Throwing order")).toBeVisible({ timeout: 15_000 });
	await expect(page.getByRole("status")).toBeVisible({ timeout: 45_000 });
	await expect(page.getByRole("status")).toContainText(`Winner $${win.toFixed(2)}`);
	await expect.poll(() => balance(page), { timeout: 15_000 }).toBeCloseTo(before - 1 + win, 2);
});
