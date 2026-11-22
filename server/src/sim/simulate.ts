// The outcome engine entry point (DICE-MAGIC-SPEC §9): pure in (serverSeed, clientSeed, nonce, config). The verifier
// is this same function.

import { type Colour, COLOURS, PHYSICS_V1, type PhysicsConfig } from "./config.ts";
import { drawThrows, type Throw, type ThrowInfo } from "./throws.ts";
import { type FinalDie, type Knockout, runWorld } from "./world.ts";
import { byteStream } from "../rng.ts";

export interface SimResult {
	version: string;
	/** Throwing order, first to last. */
	order: Colour[];
	/** Throw parameters, in throwing order. */
	throws: Throw[];
	keyframeHz: number;
	/** keyframes[frame][colourIndex] = [x, y, z, qw, qx, qy, qz]; colourIndex follows COLOURS. */
	keyframes: number[][][];
	/** Seconds into the round each colour is thrown, by COLOURS index. */
	thrownAt: number[];
	/** Final state per colour, by COLOURS index. */
	final: (FinalDie & { colour: Colour; distance: number })[];
	duration: number;
	timedOut: boolean;
	/** How each die was thrown, in throwing order. Empty for a version that throws at random. */
	thrown: ThrowInfo[];
	knockouts: Knockout[];
}

export function simulate(
	serverSeed: string,
	clientSeed: string,
	nonce: number,
	cfg: PhysicsConfig = PHYSICS_V1
): SimResult {
	const { order, throws } = drawThrows(byteStream(serverSeed, clientSeed, nonce), cfg);
	const world = runWorld(throws, cfg);
	return {
		version: cfg.version,
		order,
		throws,
		keyframeHz: 1 / (cfg.dt * cfg.keyframeEvery),
		keyframes: world.keyframes,
		thrownAt: world.thrownAt,
		final: world.finals.map((f, i) => ({
			...f,
			colour: COLOURS[i],
			distance: Math.round(Math.sqrt(f.position[0] ** 2 + f.position[1] ** 2) * 1e6) / 1e6
		})),
		duration: world.duration,
		timedOut: world.timedOut,
		thrown: world.thrown,
		knockouts: world.knockouts
	};
}
