import { useEffect } from "react";

import { connectRounds, setOnSessionExpired } from "@api";
import { applyRoundMessage, settleRound } from "@components/system/roundController";
import { GAME_MODE } from "@constants/config";
import { useGameStore } from "@stores/gameStore";
import { useRoundStore } from "@stores/roundStore";
import { useSharedRoundStore } from "@stores/sharedRoundStore";
import { endsAt } from "@utils/playback";

/**
 * The only file that wires API-layer events into stores (docs/ARCHITECTURE.md §7, §39) — no store imports `@api`
 * directly. A game adds its other cross-store effects here, since no store may subscribe to another. Headless:
 * renders nothing, mount once as a sibling of <Application>. The one-shot boot reconcile lives next door in
 * `roundRecovery.ts`.
 *
 * In multi mode it also follows the shared round over the socket. It also settles each round: when the replay of the current round ends, the server is asked to end it (which pays a
 * win) and betting unlocks.
 */
export function StoreSync() {
	const phase = useGameStore(state => state.phase);
	const setPhase = useGameStore(state => state.setPhase);
	const round = useRoundStore(state => state.round);
	const finished = useRoundStore(state => state.finished);

	useEffect(() => {
		setOnSessionExpired(() => setPhase("loading"));
	}, [setPhase]);

	// Multi mode: once the game is up, follow the shared round the server pushes (it resends a full snapshot on every
	// reconnect, so recovering from a drop is just reconnecting).
	useEffect(() => {
		if (GAME_MODE !== "multi" || phase !== "game") return;
		const { setConnected } = useSharedRoundStore.getState();
		const close = connectRounds({ onMessage: message => applyRoundMessage(message), onStatus: setConnected });
		return () => {
			close();
			setConnected(false);
		};
	}, [phase]);

	useEffect(() => {
		if (!round || finished) return;
		const timer = setTimeout(() => settleRound().catch(console.error), Math.max(0, endsAt(round) - Date.now()));
		return () => clearTimeout(timer);
	}, [round, finished]);

	return null;
}
