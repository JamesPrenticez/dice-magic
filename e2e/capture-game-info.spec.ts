import { mkdirSync, writeFileSync } from "node:fs";

import { type Locator, type Page, test } from "@playwright/test";

import { forceWinner, placeBet } from "./helpers";

// Regenerates the screenshots the game info shows (src/assets/game-info/*.webp) from the real game, so they match the
// UI. Skipped in normal runs. Re-run it whenever the bottom bar, scoreboard or replay panel changes:
//   CAPTURE=1 pnpm exec playwright test capture-game-info --project=desktop-chrome
test.skip(!process.env.CAPTURE, "only runs to regenerate the game info images (CAPTURE=1)");
test.use({ deviceScaleFactor: 2 });
test.setTimeout(120_000);

const OUT = "src/assets/game-info";
const DESKTOP = { width: 1280, height: 720 };
const PORTRAIT = { width: 390, height: 844 };

type Box = { x: number; y: number; width: number; height: number };

/** The smallest box holding every locator, padded and kept inside the page. */
async function around(page: Page, locators: Locator[], pad: number): Promise<Box> {
	const boxes = await Promise.all(locators.map(l => l.boundingBox()));
	const found = boxes.filter((b): b is Box => b !== null);
	const x = Math.max(0, Math.min(...found.map(b => b.x)) - pad);
	const y = Math.max(0, Math.min(...found.map(b => b.y)) - pad);
	const right = Math.max(...found.map(b => b.x + b.width)) + pad;
	const bottom = Math.max(...found.map(b => b.y + b.height)) + pad;
	const view = page.viewportSize()!;
	return { x, y, width: Math.min(right, view.width) - x, height: Math.min(bottom, view.height) - y };
}

/** Screenshots `clip` and saves it as a WebP (Playwright only writes PNG and JPEG, so the browser converts it). */
async function save(page: Page, name: string, clip: Box) {
	const png = await page.screenshot({ clip });
	const webp = await page.evaluate(
		base64 =>
			new Promise<string>(resolve => {
				const img = new Image();
				img.onload = () => {
					const canvas = document.createElement("canvas");
					canvas.width = img.width;
					canvas.height = img.height;
					canvas.getContext("2d")!.drawImage(img, 0, 0);
					resolve(canvas.toDataURL("image/webp", 0.85).split(",")[1]);
				};
				img.src = `data:image/png;base64,${base64}`;
			}),
		png.toString("base64")
	);
	mkdirSync(OUT, { recursive: true });
	writeFileSync(`${OUT}/${name}.webp`, Buffer.from(webp, "base64"));
}

/** Hides the fixed bottom bar (the nearest fixed ancestor of the bet button) without removing it. */
function hideBottomBar(page: Page) {
	return page.evaluate(() => {
		let node = document.querySelector<HTMLElement>('button[aria-label="Place a bet"]');
		while (node && getComputedStyle(node).position !== "fixed") node = node.parentElement;
		if (node) node.style.visibility = "hidden";
	});
}

/** Draws numbered badges on the controls, in the order the game info's Controls list gives them. */
async function numberControls(page: Page) {
	const controls = [
		page.getByRole("group", { name: "Pick a colour" }),
		page.getByRole("button", { name: /^bet\s/i }),
		page.getByRole("button", { name: "Place a bet", exact: true }),
		page.getByText("Balance", { exact: true }).locator(".."),
		page.getByRole("button", { name: /mute/i }),
		page.getByRole("button", { name: "Menu", exact: true })
	];
	const corners = await Promise.all(controls.map(async c => (await c.boundingBox())!));
	await page.evaluate(points => {
		points.forEach(({ x, y }, i) => {
			const badge = document.createElement("div");
			badge.textContent = String(i + 1);
			badge.style.cssText = `position:fixed;z-index:99999;left:${x}px;top:${y}px;width:26px;height:26px;margin:-26px 0 0 -16px;
				display:flex;align-items:center;justify-content:center;border-radius:50%;background:#f2b93a;color:#000;
				border:2px solid #000;font:700 15px sans-serif;pointer-events:none`;
			document.body.appendChild(badge);
		});
	}, corners);
	return controls;
}

test("the three steps of a round", async ({ page }) => {
	await page.setViewportSize(DESKTOP);
	await page.goto("/");
	await page.getByRole("button", { name: "green", exact: true }).click();
	const bar = [
		page.getByRole("group", { name: "Pick a colour" }),
		page.getByRole("button", { name: /^bet\s/i }),
		page.getByRole("button", { name: "Place a bet", exact: true })
	];
	await save(page, "step-1-bet", await around(page, bar, 18));

	// A green win for the result shot (server-wide, so it is cleared again below).
	await forceWinner(page, "green");
	await placeBet(page, "green");
	await hideBottomBar(page); // the arena runs under it; the arena shots are about the dice
	await page.getByText("The dice are rolling…").waitFor({ timeout: 20_000 });
	await page.waitForTimeout(450); // early: the dice are thrown one after another and settle within a couple of seconds
	await save(page, "step-2-roll", { x: 330, y: 20, width: 620, height: 590 });

	await page.getByRole("table", { name: "Scores" }).waitFor({ timeout: 40_000 });
	await page.waitForTimeout(1500);
	await save(page, "step-3-result", { x: 330, y: 20, width: 620, height: 590 });
	await forceWinner(page);
});

test("the controls, numbered, on a wide and a narrow screen", async ({ page }) => {
	for (const [name, viewport] of [
		["controls-desktop", DESKTOP],
		["controls-portrait", PORTRAIT]
	] as const) {
		await page.setViewportSize(viewport);
		await page.goto("/");
		await page.getByRole("button", { name: "green", exact: true }).click();
		const controls = await numberControls(page);
		const bar = { ...(await around(page, controls, 34)) };
		await save(page, name, viewport === PORTRAIT ? { ...bar, y: bar.y - 6, x: 0, width: viewport.width } : bar);
	}
});

test("the replay panel", async ({ page }) => {
	await page.setViewportSize(DESKTOP);
	await page.goto("/?replay=true&game=dice-magic&version=1&mode=red&event=3&amount=1000000");
	const play = page.getByRole("button", { name: "Play", exact: true });
	await play.waitFor({ timeout: 30_000 });
	await save(page, "replay", await around(page, [play.locator("../..")], 14));
});
