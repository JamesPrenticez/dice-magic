import { useRoundStore } from "@stores/roundStore";
import { type Stage, stageOf } from "@utils/playback";

import { useNow } from "./useNow";

/** Where the current round's replay is, or null when there is no round. Re-read every 100 ms. */
export function useRoundStage(): Stage | null {
	const round = useRoundStore(s => s.round);
	const now = useNow();
	return round ? stageOf(round, now) : null;
}
