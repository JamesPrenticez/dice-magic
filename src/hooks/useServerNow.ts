import { useEffect, useState } from "react";

import { useRoundStore } from "@stores/roundStore";

/**
 * The server's clock, in ms, re-read every `intervalMs` so a countdown or phase label stays current. Local time plus
 * the offset roundStore measured on the last server message — every client counts down to the same instant even if
 * its own clock is wrong.
 */
export function useServerNow(intervalMs = 250): number {
	const offset = useRoundStore(s => s.clockOffset);
	const [local, setLocal] = useState(() => Date.now());

	useEffect(() => {
		const id = setInterval(() => setLocal(Date.now()), intervalMs);
		return () => clearInterval(id);
	}, [intervalMs]);

	return local + offset;
}
