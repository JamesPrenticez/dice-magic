import { useEffect } from "react";

import { useAudioStore } from "@stores/audioStore";
import { useRoundStore } from "@stores/roundStore";
import { betResult } from "@utils/playback";
import { MUSIC, playMusic, playSfx, setMasterVolume, setMuted, SFX } from "@utils/sound";

/**
 * Headless: applies the player's mute/volume and turns the round's presentation into sound. Like `StoreSync`,
 * it is the one place that listens — no store or scene knows about audio. Mount once as a sibling of
 * <Application>. A game adds its own cues here (and music via `playMusic`).
 */
export function AudioSync({ playing, resultOpen }: { playing: boolean; resultOpen: boolean }) {
	const muted = useAudioStore(s => s.muted);
	const masterVolume = useAudioStore(s => s.masterVolume);

	useEffect(() => setMuted(muted), [muted]);
	useEffect(() => setMasterVolume(masterVolume), [masterVolume]);

	useEffect(() => playMusic(MUSIC.background), []);

	useEffect(() => {
		if (playing) playSfx(SFX.play);
	}, [playing]);

	useEffect(() => {
		if (!resultOpen) return;
		const round = useRoundStore.getState().round;
		const result = round && betResult(round);
		if (result) playSfx(result === "won" ? SFX.win : SFX.fail);
	}, [resultOpen]);

	return null;
}
