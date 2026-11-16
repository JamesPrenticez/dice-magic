import { expect, type Page } from "@playwright/test";

export const API = "http://127.0.0.1:4201";

/** The balance readout, as a number. */
export async function balance(page: Page) {
	const text = await page.getByText("Balance", { exact: true }).locator("..").innerText();
	return Number(text.replace(/[^0-9.]/g, ""));
}

/** The balance once its count-up animation has stopped: positive, and unchanged across two reads. */
export async function settledBalance(page: Page) {
	let last = -1;
	await expect
		.poll(async () => {
			const now = await balance(page);
			const stable = now > 0 && now === last;
			last = now;
			return stable;
		})
		.toBe(true);
	return last;
}

/** Waits for a betting window with enough time left to act in. Rounds are global and run on the server's clock,
 *  so a test may arrive at any point in one. */
export async function waitForBetting(page: Page, minSeconds = 4) {
	await expect
		.poll(
			async () =>
				Number(
					await page
						.getByRole("timer")
						.textContent({ timeout: 1000 })
						.catch(() => "0")
				),
			{
				timeout: 60_000
			}
		)
		.toBeGreaterThanOrEqual(minSeconds);
}

/** Pins every round to one winning colour (dev server only); `undefined` clears it. */
export function forceWinner(page: Page, winner?: string) {
	return page.request.post(`${API}/api/debug/force-outcome`, { data: winner ? { winner } : {} });
}
