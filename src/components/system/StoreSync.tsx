import { useEffect } from "react";

import { setOnSessionExpired } from "@api";
import { useGameStore } from "@stores/gameStore";

/**
 * The only file that wires API-layer events into stores (docs/ARCHITECTURE.md §7, §39) —
 * no store imports `@api` directly. A game adds its other cross-store effects here, since
 * no store may subscribe to another. Headless: renders nothing, mount once as a sibling of
 * <Application>. The one-shot boot/reconnect reconcile lives next door in `roundRecovery.ts`.
 */
export function StoreSync() {
	const setPhase = useGameStore(state => state.setPhase);

	useEffect(() => {
		setOnSessionExpired(() => setPhase("loading"));
	}, [setPhase]);

	return null;
}
