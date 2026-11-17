import "@testing-library/jest-dom/vitest";

// jsdom has no matchMedia; nothing matches, so components take their roomy (non-phone) layout.
window.matchMedia ??= (query: string) =>
	({
		matches: false,
		media: query,
		addEventListener: () => {},
		removeEventListener: () => {}
	}) as unknown as MediaQueryList;
