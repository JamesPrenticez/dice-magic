// The Dice Magic round outcome: scoring a finished simulation and the pure, deterministic roll that
// server/scripts/generate-rounds.ts turns into the Math SDK's books. Bets and payouts live in routes/rgs.ts.

import { type Colour, COLOURS, PHYSICS_V1, type PhysicsConfig } from "./sim/config.ts";
import type { Quat, Vec3 } from "./sim/math.ts";
import { type SimResult, simulate } from "./sim/simulate.ts";
import type { Throw, ThrowInfo } from "./sim/throws.ts";
import type { Knockout } from "./sim/world.ts";

export interface DiceResult {
	colour: Colour;
	/** Number facing up when the die came to rest. */
	face: number;
	/** Centre-to-centre distance from the arena centre, cm, quantised to 1e-6. */
	distance: number;
	eliminated: boolean;
	/** face − distance, quantised to 1e-6; null when eliminated (it cannot win). */
	score: number | null;
	position: Vec3;
	orientation: Quat;
}

/** Everything the proof needs (spec §6): enough to replay and compare, without the presentation keyframes. */
export interface DiceOutcome {
	/** Physics config version the round was simulated with. */
	version: string;
	order: Colour[];
	throws: Throw[];
	/** One entry per colour, in COLOURS order. */
	dice: DiceResult[];
	/** Surviving colours sharing the highest score; empty if every die was eliminated. */
	winners: Colour[];
}

/** What the client plays back — never needed to verify or settle. */
export interface DicePlayback {
	keyframeHz: number;
	/** keyframes[frame][colourIndex] = [x, y, z, qw, qx, qy, qz]. */
	keyframes: number[][][];
	/** Seconds into the round each colour is thrown, by COLOURS index. */
	thrownAt: number[];
	duration: number;
	/** How each die was thrown, in throwing order, and which dice another die knocked out. Aimed-throw versions only,
	 *  so the commentary has something to say; a version that throws at random leaves them out. */
	throws?: ThrowInfo[];
	knockouts?: Knockout[];
}

const round6 = (x: number) => Math.round(x * 1e6) / 1e6;

/** Scores finished dice: face − distance, highest surviving score wins, exact ties at 1e-6 are joint winners. */
export function scoreDice(
	final: Pick<SimResult["final"][number], "colour" | "face" | "distance" | "eliminated" | "position" | "orientation">[]
): {
	dice: DiceResult[];
	winners: Colour[];
} {
	const dice = final.map(f => ({
		colour: f.colour,
		face: f.face,
		distance: f.distance,
		eliminated: f.eliminated,
		score: f.eliminated ? null : round6(f.face - f.distance),
		position: f.position,
		orientation: f.orientation
	}));
	const scores = dice.flatMap(d => (d.score === null ? [] : [d.score]));
	const top = Math.max(...scores);
	return { dice, winners: scores.length ? COLOURS.filter((_, i) => dice[i].score === top) : [] };
}

/** The pure dice roll: deterministic in (serverSeed, clientSeed, nonce, physics config) — what verify replays. */
export function rollDiceRound(
	serverSeed: string,
	clientSeed: string,
	nonce: number,
	cfg: PhysicsConfig = PHYSICS_V1
): { outcome: DiceOutcome; playback: DicePlayback } {
	const sim = simulate(serverSeed, clientSeed, nonce, cfg);
	const { dice, winners } = scoreDice(sim.final);
	return {
		outcome: { version: sim.version, order: sim.order, throws: sim.throws, dice, winners },
		playback: {
			keyframeHz: sim.keyframeHz,
			keyframes: sim.keyframes,
			thrownAt: sim.thrownAt,
			duration: sim.duration,
			...(sim.thrown.length ? { throws: sim.thrown, knockouts: sim.knockouts } : {})
		}
	};
}
