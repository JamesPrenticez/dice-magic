import { useEffect } from "react";

import { connectRounds, setOnSessionExpired } from "@api";
import { syncBalance } from "@components/system/roundController";
import { useGameStore } from "@stores/gameStore";
import { useRoundStore } from "@stores/roundStore";

/**
 * The only file that wires API-layer events into stores (docs/ARCHITECTURE.md §7, §39) —
 * no store imports `@api` directly. A game adds its other cross-store effects here, since
 * no store may subscribe to another. Headless: renders nothing, mount once as a sibling of
 * <Application>. The one-shot boot reconcile lives next door in `roundRecovery.ts`.
 *
 * Once the game is up it opens the round socket: every push replaces the mirrored round and the player's bet, and
 * the balance is re-read when a round settles (the server has paid out by then).
 */
export function StoreSync() {
	const phase = useGameStore(state => state.phase);
	const setPhase = useGameStore(state => state.setPhase);

	useEffect(() => {
		setOnSessionExpired(() => setPhase("loading"));
	}, [setPhase]);

	useEffect(() => {
		if (phase !== "game") return;
		const { applyMessage, setConnected } = useRoundStore.getState();
		const close = connectRounds({
			onMessage: message => {
				applyMessage(message);
				if (message.type === "settled") syncBalance().catch(console.error);
			},
			onStatus: setConnected
		});
		return () => {
			close();
			setConnected(false);
		};
	}, [phase]);

	return null;
}
