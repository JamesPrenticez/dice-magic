import { defineConfig, devices } from "@playwright/test";

// Cover desktop + landscape mobile + portrait mobile, across Chrome, Firefox,
// and Safari (see ANIMO.md). Adjust the dev-server command/port per project
// (this repo's own playwright.config.ts starts both the API and frontend
// itself — copy that pattern if the project has a backend to boot too).
export default defineConfig({
	testDir: "./e2e",
	testIgnore: ["**/multi/**", "**/staging/**"], // these run under playwright.multi.config.ts and playwright.staging.config.ts
	fullyParallel: false,
	workers: 1, // the forced outcome and the wallet are server-wide, so specs in different files cannot share the server
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	reporter: "html",
	use: {
		baseURL: "http://localhost:4200",
		trace: "on-first-retry",
		// Skip the tutorial so every spec lands in the game; tutorial.spec.ts opts back in.
		storageState: {
			cookies: [],
			origins: [{ origin: "http://localhost:4200", localStorage: [{ name: "dice-magic.skipTutorial", value: "true" }] }]
		}
	},
	webServer: {
		command: "pnpm dev",
		env: { VITE_DEBUG: "true" },
		url: "http://localhost:4200",
		reuseExistingServer: !process.env.CI
	},
	projects: [
		{ name: "desktop-chrome", use: { ...devices["Desktop Chrome"] } },
		{ name: "desktop-firefox", use: { ...devices["Desktop Firefox"] } },
		{ name: "desktop-safari", use: { ...devices["Desktop Safari"] } },

		{ name: "mobile-portrait-chrome", use: { ...devices["Pixel 7"] } },
		{ name: "mobile-portrait-safari", use: { ...devices["iPhone 14"] } },

		{
			name: "mobile-landscape-chrome",
			use: { ...devices["Pixel 7 landscape"] }
		},
		{
			name: "mobile-landscape-safari",
			use: { ...devices["iPhone 14 landscape"] }
		}
	]
});
