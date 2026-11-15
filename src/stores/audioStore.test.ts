import { beforeEach, expect, it } from "vitest";

import { useAudioStore } from "./audioStore";

beforeEach(() => {
	useAudioStore.setState({ muted: false, masterVolume: 1 });
});

it("starts unmuted at full volume", () => {
	expect(useAudioStore.getState()).toMatchObject({ muted: false, masterVolume: 1 });
});

it("toggleMuted flips the mute, and setMasterVolume sets the volume", () => {
	useAudioStore.getState().toggleMuted();
	expect(useAudioStore.getState().muted).toBe(true);
	useAudioStore.getState().toggleMuted();
	expect(useAudioStore.getState().muted).toBe(false);

	useAudioStore.getState().setMasterVolume(0.25);
	expect(useAudioStore.getState().masterVolume).toBe(0.25);
});
