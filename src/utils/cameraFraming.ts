// Where the camera should look: pure, so the scene only has to ease toward it. Presentation only — it reads the
// winners the server decided and decides nothing.

import type { DieSample } from "./playback";

/** Everything inside this radius (cm) stays in frame: the arena plus the throwing positions. */
export const FIT_RADIUS = 31;
/** Never zoom in closer than this (cm of radius), so a lone die still shows the board around it. */
const MIN_RADIUS = 8;
/** Room (cm) kept around the dice being framed. */
const MARGIN = 5;

export interface Framing {
	/** Point to look at, cm, sim frame (z up). */
	center: [number, number, number];
	/** Radius (cm) of the sphere that must stay in view. */
	radius: number;
}

const WIDE: Framing = { center: [0, 0, 0], radius: FIT_RADIUS };

/** Zooms in on the winners once the round is decided; the whole arena before that, or when nobody won. */
export function frameDice(samples: DieSample[]): Framing {
	const winners = samples.filter(s => s.visible && s.state === "winner");
	if (!winners.length) return WIDE;

	const mid = [0, 1, 2].map(k => {
		const values = winners.map(s => s.position[k]);
		return (Math.min(...values) + Math.max(...values)) / 2;
	}) as Framing["center"];
	const reach = Math.max(...winners.map(s => Math.hypot(...s.position.map((v, k) => v - mid[k]))));
	return { center: mid, radius: Math.min(FIT_RADIUS, Math.max(MIN_RADIUS, reach + MARGIN)) };
}
