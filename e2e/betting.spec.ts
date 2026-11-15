import { expect, type Page, test } from "@playwright/test";

const API = "http://127.0.0.1:4201";

/** The balance readout, as a number. */
async function balance(page: Page) {
	const text = await page.getByText("Balance", { exact: true }).locator("..").innerText();
	return Number(text.replace(/[^0-9.]/g, ""));
}

test("playing takes the stake off the balance and settling pays the server's payout back", async ({ page }) => {
	await page.goto("/");
	await expect(page.getByRole("button", { name: "Play", exact: true })).toBeEnabled({ timeout: 60_000 });
	// The readout counts up from 0 to the server's starting balance (DEV_BALANCE); wait for it to arrive.
	await expect.poll(() => balance(page)).toBe(1000);
	const before = await balance(page);

	// Pin the outcome so the payout is known: a $1.00 stake at 2.00x returns $2.00.
	await page.request.post(`${API}/api/debug/force-outcome`, { data: { multiplier: "2.00" } });
	try {
		const started = page.waitForResponse(
			r => r.url().endsWith("/api/game/play") && r.request().postData()?.includes("start") === true
		);
		await page.getByRole("button", { name: "Play", exact: true }).click();

		// The stake is the default $1.00, and the server answers with the round's payout.
		const { message } = await (await started).json();
		expect(message.stake).toBe("1.00");
		expect(message.payout.total).toBe("2.00");

		// Once the round settles, the balance is what the server reports: stake out, payout in.
		await expect.poll(() => balance(page), { timeout: 15_000 }).toBeCloseTo(before - 1 + 2, 2);
	} finally {
		await page.request.post(`${API}/api/debug/force-outcome`, { data: {} });
	}
});
