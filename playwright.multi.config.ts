import { defineConfig } from "@playwright/test";

import base from "./playwright.config";

// The multiplayer build: `pnpm dev:multi` boots the client (VITE_GAME_MODE=multi) and the multiplayer RGS
// (SERVER_MODE=multi). Same browser projects as the default config; run with `pnpm e2e:multi`.
export default defineConfig({
	...base,
	testDir: "./e2e/multi",
	testIgnore: [],
	reporter: [["html", { outputFolder: "playwright-report-multi" }]],
	webServer: { ...base.webServer, command: "pnpm dev:multi" } as NonNullable<typeof base.webServer>
});
