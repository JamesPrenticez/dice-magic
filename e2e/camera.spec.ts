import { expect, test } from "@playwright/test";

// The 3D arena is a WebGL canvas, so the view is judged by what it draws.
test("the player can tilt the arena by dragging, and double-click puts the view back", async ({ page }) => {
	await page.goto("/");
	const arena = page.locator("canvas[aria-hidden='true']");
	await expect(arena).toBeVisible();
	// The glove hint and other CSS animations sit over the canvas; freeze them so only the 3D view can differ.
	const shoot = () => arena.screenshot({ animations: "disabled" });

	// Wait until the arena stops changing (tray texture loaded, dice settled) before taking the baseline.
	let before = await shoot();
	await expect
		.poll(async () => {
			const next = await shoot();
			const same = next.equals(before);
			before = next;
			return same;
		})
		.toBe(true);
	const box = (await arena.boundingBox())!;
	const [x, y] = [box.x + box.width / 2, box.y + box.height / 3];

	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x, y - 150, { steps: 10 });
	await page.mouse.up();
	await page.waitForTimeout(300);
	expect(await shoot()).not.toEqual(before);

	await page.mouse.dblclick(x, y);
	await expect.poll(async () => (await shoot()).equals(before)).toBe(true);
});
