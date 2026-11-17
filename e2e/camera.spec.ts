import { expect, test } from "@playwright/test";

// The 3D arena is a WebGL canvas, so the view is judged by what it draws.
test("the player can tilt the arena by dragging, and double-click puts the view back", async ({ page }) => {
	await page.goto("/");
	const arena = page.locator("canvas[aria-hidden='true']");
	await expect(arena).toBeVisible();
	await page.waitForTimeout(500); // let the first frames draw

	const before = await arena.screenshot();
	const box = (await arena.boundingBox())!;
	const [x, y] = [box.x + box.width / 2, box.y + box.height / 3];

	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x, y - 150, { steps: 10 });
	await page.mouse.up();
	await page.waitForTimeout(300);
	expect(await arena.screenshot()).not.toEqual(before);

	await page.mouse.dblclick(x, y);
	await page.waitForTimeout(300);
	expect(await arena.screenshot()).toEqual(before);
});
