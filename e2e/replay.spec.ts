import { expect, test } from "@playwright/test";

import { placeBet, settledBalance } from "./helpers";

// Red's book 3 is a plain win (3.22x for red, nothing for the others), so its replay is known without dealing a bet.
// Red's books 50, 20 and 247 are a 20, a bullseye and a 20 in the bullseye: 5x, 7x and the 50x max win. Green's book 1
// is a loss. These ids are from the PHYSICS_V2 books: regenerating the rounds changes them.
const replayUrl = (mode: string, event: number | string, amount = 2_000_000) =>
	`/?replay=true&game=dice-magic&version=1&mode=${mode}&event=${event}&amount=${amount}`;

// The mock keeps one colour's books in memory at a time, so parallel replays of different colours keep reloading them.
test.describe.configure({ mode: "serial" });
test.setTimeout(90_000);

test("a replay loads on its own, shows the bet and its cost, and has no betting controls", async ({ page }) => {
	const requests: string[] = [];
	page.on("request", r => requests.push(new URL(r.url()).pathname));

	await page.goto(replayUrl("red", 3));

	await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible({ timeout: 20_000 });
	await expect(page.getByText("Bet on").locator("..")).toContainText("red");
	await expect(page.getByText("Real cost").locator("..")).toContainText("$2.00");
	await expect(page.getByRole("button", { name: "Place a bet", exact: true })).toHaveCount(0);
	await expect(page.getByText("Balance", { exact: true })).toHaveCount(0);

	// The shared link needs no session: only the replay endpoint is called.
	expect(requests.some(p => p.startsWith("/bet/replay/"))).toBe(true);
	expect(requests.filter(p => p.startsWith("/wallet/") || p.startsWith("/api/session"))).toEqual([]);
});

test("Play replays the round exactly as dealt, keeps the win in view, and Play again replays it", async ({ page }) => {
	await page.goto(replayUrl("red", 3));
	await page.getByRole("button", { name: "Play", exact: true }).click();

	await expect(page.getByRole("button", { name: "Play", exact: true })).toHaveCount(0);
	await expect(page.getByText("The dice are rolling…")).toBeVisible({ timeout: 15_000 });

	// Results: the book's winner, its payout, and a way to watch it again.
	await expect(page.getByRole("table", { name: "Scores" }).getByRole("row", { name: /red/ })).toContainText("★", {
		timeout: 30_000
	});
	await expect(page.getByText("Payout").locator("..")).toContainText("3.22x");
	await expect(page.getByText("Win", { exact: true }).locator("..")).toContainText("$6.44");

	await page.getByRole("button", { name: "Play again", exact: true }).click();
	await expect(page.getByRole("button", { name: "Play again", exact: true })).toHaveCount(0);
	await expect(page.getByText("Throwing order")).toBeVisible();
});

for (const [event, label, multiplier, announced] of [
	[50, "a win on a 20", "5.00x", "Rolled a 20!"],
	[20, "a win in the bullseye", "7.00x", "Bullseye!"],
	[247, "a 20 in the bullseye", "50.00x", "A 20 in the bullseye! Max win!"]
] as const) {
	test(`replaying ${label} pays ${multiplier} and announces it`, async ({ page }) => {
		await page.goto(replayUrl("red", event, 1_000_000));
		await page.getByRole("button", { name: "Play", exact: true }).click();

		await expect(page.getByRole("button", { name: "Play again", exact: true })).toBeVisible({ timeout: 45_000 });
		await expect(page.getByText("Payout").locator("..")).toContainText(multiplier);
		await expect(page.getByRole("status")).toContainText(announced);
		await expect(page.getByRole("status")).toContainText(multiplier);
	});
}

test("a losing replay shows no win", async ({ page }) => {
	await page.goto(replayUrl("green", 1));
	await page.getByRole("button", { name: "Play", exact: true }).click();

	await expect(page.getByRole("button", { name: "Play again", exact: true })).toBeVisible({ timeout: 45_000 });
	await expect(page.getByText("Win", { exact: true }).locator("..")).toContainText("$0.00");
});

test("an unknown event or an incomplete link shows an error and never falls back to play", async ({ page }) => {
	await page.goto(replayUrl("red", 999_999));
	await expect(page.getByRole("alert")).toHaveText("This replay could not be loaded.");

	await page.goto("/?replay=true&mode=red");
	await expect(page.getByRole("alert")).toHaveText("This replay could not be loaded.");
	await expect(page.getByRole("button", { name: "Place a bet", exact: true })).toHaveCount(0);
});

test("the menu replays the round just played, in game, and closing it returns to the game untouched", async ({
	page
}) => {
	await page.goto("/");
	const before = await settledBalance(page);
	const menu = page.getByRole("button", { name: "Menu", exact: true });
	const replayItem = page.getByRole("menuitem", { name: /replay last round/i });

	// Nothing to replay before a round has been played.
	await menu.click();
	await expect(replayItem).toBeDisabled();
	await menu.click();

	const { round } = await placeBet(page, "red");
	const simId = round.state[0].id;
	const payout = (round.payout / 1_000_000).toFixed(2);

	// Not while the round is still in play; once it has settled the menu offers it.
	await menu.click();
	await expect(replayItem).toBeEnabled({ timeout: 45_000 });
	const fetched = page.waitForRequest(r => r.url().endsWith(`/bet/replay/dice-magic/1/red/${simId}`));
	await replayItem.click();
	await fetched;

	// The replay screen takes over from the bottom bar, and shows what the server dealt for that bet.
	await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible({ timeout: 20_000 });
	await expect(page.getByRole("button", { name: "Place a bet", exact: true })).toHaveCount(0);
	await expect(page.getByText("Real cost").locator("..")).toContainText("$1.00");
	await page.getByRole("button", { name: "Play", exact: true }).click();
	await expect(page.getByRole("button", { name: "Play again", exact: true })).toBeVisible({ timeout: 45_000 });
	await expect(page.getByText("Payout").locator("..")).toContainText(`${round.payoutMultiplier.toFixed(2)}x`);
	await expect(page.getByText("Win", { exact: true }).locator("..")).toContainText(`$${payout}`);

	// Close: back to the game with betting open and the balance exactly as the bet left it.
	await page.getByRole("button", { name: "Close", exact: true }).click();
	await expect(page.getByRole("button", { name: "Place a bet", exact: true })).toBeVisible();
	expect(await settledBalance(page)).toBeCloseTo(before - 1 + Number(payout), 2);
});
