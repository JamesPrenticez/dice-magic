/** Textures drawn well under their source size get mipmaps so fine detail doesn't shimmer. */
export const mipmapped = (src: string) => ({
	src,
	data: { autoGenerateMipmaps: true }
});

/**
 * Everything the game scenes draw from the first frame, so nothing pops in after the loading screen.
 * Import each asset (`import url from "@assets/…"`) and list it here — `loadBootAssets` waits on all of it.
 */
export const PIXI_ASSETS: (string | ReturnType<typeof mipmapped>)[] = [];

/** Images only the DOM draws (buttons, modals, portraits) — `preloadImages` keeps them out of the
 *  browser's lazy fetch path. Anything under `src/assets/ui/` is picked up automatically. */
export const DOM_IMAGE_URLS = Object.values(
	import.meta.glob<string>("../assets/ui/*.{webp,png,svg,jpg}", { eager: true, query: "?url", import: "default" })
);

/** Fonts the loading screen waits on (`@font-face` rules live in src/styles/fonts.css). */
export const FONTS = [
	'1em "Otomanopee One"',
	"400 1em Aronui",
	"700 1em Aronui",
	"italic 400 1em Aronui",
	"italic 700 1em Aronui"
];
