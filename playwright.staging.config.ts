import { defineConfig } from "@playwright/test";

import base from "./playwright.config";

// The staging build: one frontend and one backend serving both games, with the mode switch (`pnpm dev:staging`).
// Same browser projects as the default config; run with `pnpm e2e:staging`.
export default defineConfig({
	...base,
	testDir: "./e2e/staging",
	testIgnore: [],
	reporter: [["html", { outputFolder: "playwright-report-staging" }]],
	webServer: { ...base.webServer, command: "pnpm dev:staging" } as NonNullable<typeof base.webServer>
});
