import { Howler } from "howler";
import { beforeEach, expect, it, vi } from "vitest";

import {
	MUSIC,
	playMusic,
	playSfx,
	preloadSounds,
	setMasterVolume,
	setMuted,
	SFX,
	SOUND_COUNT,
	stopSfx
} from "./sound";

// A Howl that "loads" the moment something listens for it, and records what was asked of it.
const mocks = vi.hoisted(() => {
	const made: {
		src: string;
		loop: boolean;
		html5: boolean;
		handlers: Record<string, () => void>;
		play: () => void;
		stop: () => unknown;
	}[] = [];
	return { made };
});

vi.mock("howler", () => {
	class Howl {
		src: string;
		loop: boolean;
		play = vi.fn();
		stop = vi.fn(() => this);
		fade = vi.fn();
		volume = vi.fn(() => 1);
		playing = vi.fn(() => false);
		state = () => "unloaded";
		handlers: Record<string, () => void> = {};
		once = (event: string, fn: () => void) => {
			if (event === "load") fn();
			else this.handlers[event] = fn;
		};
		html5: boolean;
		constructor({ src, loop, html5 }: { src: string[]; loop?: boolean; html5?: boolean }) {
			this.src = src[0];
			this.loop = !!loop;
			this.html5 = !!html5;
			mocks.made.push(this);
		}
	}
	return { Howl, Howler: { volume: vi.fn(), mute: vi.fn() } };
});

beforeEach(() => vi.clearAllMocks());

it("preloadSounds waits on the effects, reporting progress up to 1, and only starts the music loading", async () => {
	const onProgress = vi.fn();

	await preloadSounds(onProgress);

	expect(onProgress).toHaveBeenCalledTimes(SOUND_COUNT);
	expect(onProgress).toHaveBeenLastCalledWith(1);
	expect(mocks.made.some(h => h.loop)).toBe(true); // the music was created, so it is fetching
});

it("playSfx restarts the sound from the top; stopSfx stops it", () => {
	playSfx(SFX.win);
	const win = mocks.made.find(h => h.src === SFX.win)!;
	expect(win.stop).toHaveBeenCalled();
	expect(win.play).toHaveBeenCalled();

	stopSfx(SFX.win);
	expect(win.stop).toHaveBeenCalledTimes(2);
});

it("mute and master volume go straight to Howler", () => {
	setMuted(true);
	setMasterVolume(0.4);

	expect(Howler.mute).toHaveBeenCalledWith(true);
	expect(Howler.volume).toHaveBeenCalledWith(0.4);
});

it("playMusic starts a looping track, and is a no-op when it is already the track", () => {
	playMusic("theme.mp3");
	const theme = mocks.made.find(h => h.src === "theme.mp3")!;
	expect(theme.loop).toBe(true);
	expect(theme.play).toHaveBeenCalledOnce();

	playMusic("theme.mp3");
	expect(theme.play).toHaveBeenCalledOnce();

	playMusic(); // fade to silence
});

it("streams the music (html5) but decodes the effects", () => {
	playMusic(MUSIC.background);
	playSfx(SFX.win);
	expect(mocks.made.find(h => h.src === MUSIC.background)?.html5).toBe(true);
	expect(mocks.made.find(h => h.src === SFX.win)?.html5).toBe(false);
});

it("starts the music once audio unlocks when autoplay blocked it", () => {
	playMusic(); // the track is module state: clear what earlier tests started
	playMusic(MUSIC.background);
	const music = mocks.made.find(h => h.src === MUSIC.background)!;
	expect(music.play).toHaveBeenCalledTimes(1);

	music.handlers.playerror(); // the browser refused: no interaction yet
	music.handlers.unlock(); // the first tap unlocked audio
	expect(music.play).toHaveBeenCalledTimes(2);
});
