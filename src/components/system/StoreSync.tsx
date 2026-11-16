import { useEffect } from "react";

import { setOnSessionExpired } from "@api";
import { settleRound } from "@components/system/roundController";
import { useGameStore } from "@stores/gameStore";
import { useRoundStore } from "@stores/roundStore";
import { endsAt } from "@utils/playback";

/**
 * The only file that wires API-layer events into stores (docs/ARCHITECTURE.md §7, §39) — no store imports `@api`
 * directly. A game adds its other cross-store effects here, since no store may subscribe to another. Headless:
 * renders nothing, mount once as a sibling of <Application>. The one-shot boot reconcile lives next door in
 * `roundRecovery.ts`.
 *
 * It also settles each round: when the replay of the current round ends, the server is asked to end it (which pays a
 * win) and betting unlocks.
 */
export function StoreSync() {
	const setPhase = useGameStore(state => state.setPhase);
	const round = useRoundStore(state => state.round);
	const finished = useRoundStore(state => state.finished);

	useEffect(() => {
		setOnSessionExpired(() => setPhase("loading"));
	}, [setPhase]);

	useEffect(() => {
		if (!round || finished) return;
		const timer = setTimeout(() => settleRound().catch(console.error), Math.max(0, endsAt(round) - Date.now()));
		return () => clearTimeout(timer);
	}, [round, finished]);

	return null;
}
