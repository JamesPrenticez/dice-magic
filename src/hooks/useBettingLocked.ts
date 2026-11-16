import { GAME_MODE } from "@constants/config";
import { useRoundStore } from "@stores/roundStore";
import { useSharedRoundStore } from "@stores/sharedRoundStore";

/** Whether the bet controls are locked. Single: from placing a bet until its round has been replayed and settled.
 *  Multi: whenever the shared round isn't open for betting. */
export function useBettingLocked(): boolean {
	const replaying = useRoundStore(s => !!s.round && !s.finished);
	const phase = useSharedRoundStore(s => s.round?.phase);
	return GAME_MODE === "multi" ? phase !== "betting" : replaying;
}
