import { useEffect, useState } from "react";

/** The local clock in ms, re-read every `intervalMs` so a replay stage or timer label stays current. */
export function useNow(intervalMs = 100): number {
	const [now, setNow] = useState(() => Date.now());

	useEffect(() => {
		const id = setInterval(() => setNow(Date.now()), intervalMs);
		return () => clearInterval(id);
	}, [intervalMs]);

	return now;
}
