import { expect, test } from "@playwright/test";

import { balance, settledBalance } from "./helpers";

test("the debug menu adds funds to the wallet", async ({ page }) => {
	await page.goto("/");
	await expect(page.getByRole("button", { name: "Place a bet", exact: true })).toBeVisible();
	const before = await settledBalance(page);

	// The menu starts closed.
	await expect(page.getByRole("group", { name: "Debug menu" })).not.toBeVisible();
	await page.getByRole("button", { name: "Debug", exact: true }).click();
	await expect(page.getByRole("group", { name: "Debug menu" })).toBeVisible();

	await page.getByLabel("Add funds").fill("500.00");
	await page.getByRole("button", { name: "Add funds", exact: true }).click();

	await expect(page.getByText("added 500.00")).toBeVisible();
	await expect.poll(() => balance(page), { timeout: 10_000 }).toBeCloseTo(before + 500, 2);
});

test("the debug menu reports a refused amount instead of changing the wallet", async ({ page }) => {
	await page.goto("/");
	const before = await settledBalance(page);

	await page.getByRole("button", { name: "Debug", exact: true }).click();
	await page.getByLabel("Add funds").fill("-5");
	await page.getByRole("button", { name: "Add funds", exact: true }).click();

	await expect(page.getByRole("status").filter({ hasText: "amount must be" })).toBeVisible();
	expect(await balance(page)).toBeCloseTo(before, 2);
});
