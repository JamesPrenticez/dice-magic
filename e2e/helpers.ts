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

/** Picks a colour and presses Bet; resolves with the RGS's /wallet/play response body. */
export async function placeBet(page: Page, colour: string) {
	await page.getByRole("button", { name: colour, exact: true }).click();
	const played = page.waitForResponse(r => r.url().endsWith("/wallet/play") && r.request().method() === "POST");
	await page.getByRole("button", { name: "Place a bet", exact: true }).click();
	return (await played).json();
}

/** Only deals rounds this colour wins alone (dev server only, server-wide); `undefined` clears it. */
export function forceWinner(page: Page, winner?: string) {
	return page.request.post(`${API}/api/debug/force-outcome`, { data: winner ? { winner } : {} });
}
