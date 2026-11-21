import { useEffect, useState } from "react";

import { useBalanceStore } from "@stores/balanceStore";
import { useRoundStore } from "@stores/roundStore";
import { DEFAULT_REPLAY_CURRENCY, replayParamsFor } from "@utils/replay";

import { ReplayScreen } from "./ReplayScreen";

/**
 * Opens the replay of the round the player just played, in game: the same screen Stake's replay link shows, fetched
 * from the same endpoint by the round's simulation id. The live round is put aside while it plays, with the arena
 * emptied for it, and put back untouched on close, so closing returns to exactly where the player was. Only offered
 * once a round has finished, so it never replaces one still in play.
 */
export function ReplayOverlay({ onClose }: { onClose: () => void }) {
	const [previous] = useState(() => {
		const { round, finished } = useRoundStore.getState();
		return { round, finished };
	});
	const currency = useBalanceStore(s => s.currency) ?? DEFAULT_REPLAY_CURRENCY;
	const [params] = useState(() => previous.round && replayParamsFor(previous.round, currency));

	useEffect(() => {
		useRoundStore.getState().clearRound();
		return () => useRoundStore.setState(previous);
	}, [previous]);

	// Nothing to name: the menu does not offer this, but a stale open must not strand the player here.
	useEffect(() => {
		if (!params) onClose();
	}, [params, onClose]);

	return params && <ReplayScreen params={params} onClose={onClose} />;
}
