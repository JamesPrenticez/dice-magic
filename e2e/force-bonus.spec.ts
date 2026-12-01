import { expect, type Page, test } from "@playwright/test";

import { forceWinner, placeBet } from "./helpers";

// The forced outcome is server-wide, so these must not run alongside each other (or the betting specs).
test.describe.configure({ mode: "serial" });
test.setTimeout(90_000);

test.afterEach(async ({ page }) => {
	await forceWinner(page); // clears the override
});

/** Closes the debug menu: on a portrait phone it covers the Bet button. */
async function closeDebug(page: Page) {
	await page.getByRole("button", { name: "Debug", exact: true }).click();
}

/** Opens the debug menu, sets the two drop-downs and presses Force. */
async function force(page: Page, winner: string | null, bonus: string | null) {
	await page.goto("/");
	await page.getByRole("button", { name: "Debug", exact: true }).click();
	if (winner) await page.getByRole("combobox", { name: "Force winner" }).selectOption({ label: winner });
	if (bonus) await page.getByRole("combobox", { name: "Force bonus" }).selectOption({ label: bonus });
	await page.getByRole("button", { name: "Force", exact: true }).click();
}

for (const [label, tier, multiplier, announced] of [
	["20 roll", "twenty", 5, "Rolled a 20!"],
	["Bullseye", "bullseye", 7, "Bullseye!"],
	["Jackpot", "max", 50, "A 20 in the bullseye! Max win!"]
] as const) {
	test(`forcing a ${label} deals one, pays ${multiplier}x and announces it`, async ({ page }) => {
		await force(page, null, label);
		await expect(page.getByRole("status").filter({ hasText: "forcing" })).toHaveText(`forcing ${label}`);
		await closeDebug(page);

		const { round } = await placeBet(page, "red");

		// A bonus on its own is the bettor's: red wins it, at that tier's payout.
		expect(round.payoutMultiplier).toBe(multiplier);
		expect(round.state[0]).toMatchObject({ bonus: tier, winners: ["red"] });

		await expect(page.getByRole("status").filter({ hasText: "Winner" })).toContainText(announced, { timeout: 45_000 });
		await expect(page.getByRole("status").filter({ hasText: "Winner" })).toContainText(`${multiplier.toFixed(2)}x`);
	});
}

test("forcing a winner from the drop-down makes that colour win, so a bet on another loses", async ({ page }) => {
	await force(page, "Green", null);
	await expect(page.getByRole("status").filter({ hasText: "forcing" })).toHaveText("forcing green");
	await closeDebug(page);

	const { round } = await placeBet(page, "purple");

	expect(round.state[0].winners).toEqual(["green"]);
	expect(round.payoutMultiplier).toBe(0);
});

test("the colour is picked from a drop-down of the four colours, never typed", async ({ page }) => {
	await page.goto("/");
	await page.getByRole("button", { name: "Debug", exact: true }).click();

	const options = page.getByRole("combobox", { name: "Force winner" }).getByRole("option");
	await expect(options).toHaveText(["Any colour", "Red", "Green", "Blue", "Purple"]);
	await expect(page.getByRole("textbox", { name: "Force winner" })).toHaveCount(0);
});
