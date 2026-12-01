import { Howl, Howler } from "howler";

import background from "@assets/audio/background.mp3";
import fail from "@assets/audio/fail.mp3";
import play from "@assets/audio/play.mp3";
import win from "@assets/audio/win.mp3";

// Looping background tracks, by name; start one with `playMusic(MUSIC.x)` from AudioSync.
export const MUSIC: Record<string, string> = { background };
export const SFX = { fail, play, win };

const howls = new Map<string, Howl>();
let track: Howl | undefined;

/** Music (`loop`) streams as an audio element: decoding megabytes of mp3 into memory up front would stall the page. */
function howl(src: string, loop = false): Howl {
	let h = howls.get(src);
	if (!h) {
		h = new Howl({ src: [src], loop, html5: loop });
		howls.set(src, h);
	}
	return h;
}

/** Number of sounds `preloadSounds` waits on: the effects. The music is big, so it loads in the background instead. */
export const SOUND_COUNT = Object.keys(SFX).length;

/** Fetches and decodes every effect up front, with the same loop settings `playSfx` uses, and starts the music
 *  loading without waiting for it (it is megabytes, and Howler queues `playMusic` until it is ready). A sound that
 *  fails to load counts as done, so it can't block the loading screen. */
export function preloadSounds(onProgress?: (fraction: number) => void): Promise<void> {
	for (const src of Object.values(MUSIC)) howl(src, true);
	const all = Object.values(SFX).map(src => howl(src));
	let done = 0;
	return Promise.all(
		all.map(
			h =>
				new Promise<void>(resolve => {
					const finish = () => {
						done += 1;
						onProgress?.(done / all.length);
						resolve();
					};
					if (h.state() === "loaded") return finish();
					h.once("load", finish);
					h.once("loaderror", finish);
				})
		)
	).then(() => undefined);
}

export function setMasterVolume(value: number) {
	Howler.volume(value);
}

/** Howler queues a decoded sound's play() made before the browser's first-tap audio unlock; a streamed track needs the retry in `playMusic`. */
export function setMuted(value: boolean) {
	Howler.mute(value);
}

const FADE_MS = 1500;

/** Crossfades the looping music to `src` (none = fade to silence); a no-op if it's already the track. */
export function playMusic(src?: string) {
	const next = src ? howl(src, true) : undefined;
	if (track === next) return;
	const prev = track;
	track = next;
	if (prev) {
		prev.fade(prev.volume(), 0, FADE_MS);
		prev.once("fade", () => track !== prev && prev.stop());
	}
	if (next) {
		if (!next.playing()) {
			next.volume(0);
			next.play();
			// A streamed (html5) track that autoplay blocked is not retried by Howler: start it once audio unlocks.
			next.once("playerror", () => next.once("unlock", () => track === next && !next.playing() && next.play()));
		}
		next.fade(next.volume(), 1, FADE_MS);
	}
}

export function playSfx(src: string) {
	howl(src).stop().play();
}

export function stopSfx(src: string) {
	howls.get(src)?.stop();
}
