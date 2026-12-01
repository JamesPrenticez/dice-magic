// Versioned physics configuration (DICE-MAGIC-SPEC §6, §10). Units: cm, seconds, mass 1, z up, arena centred on the
// origin with the floor at z = 0. A published round must always be replayed with the config named by its `version`;
// change any value here and you must add a new version (PHYSICS_V3 …) rather than edit one.

export const COLOURS = ["red", "green", "blue", "purple"] as const;
export type Colour = (typeof COLOURS)[number];

export const PHYSICS_V1 = {
	version: "physics-v1",
	/** Fixed timestep, seconds. */
	dt: 1 / 480,
	/** cm/s². */
	gravity: 981,
	/** D20 circumradius, cm. */
	diceRadius: 1.2,
	/** Flat disc floor, no side walls; a die whose centre passes this radius is eliminated. */
	arenaRadius: 20,
	friction: 0.5,
	restitution: 0.3,
	/** Impact speeds (cm/s) below this don't bounce. */
	restitutionThreshold: 40,
	/** Per-second velocity decay. */
	linearDamping: 0.1,
	angularDamping: 0.8,
	solverIterations: 12,
	/** Penetration (cm) tolerated before position correction kicks in. */
	slop: 0.005,
	/** Fraction of the remaining penetration removed per step. */
	correction: 0.2,
	/** A die has settled once it stays within this travel (cm) and turn (rad) of a reference pose … */
	settleDistance: 0.02,
	settleRotation: 0.02,
	/** … for this long. Pose, not velocity: a die leaning on another rocks in sub-visible bursts that velocity thresholds misread. */
	settleSeconds: 0.4,
	/** Below these speeds a landed die is "nearly still" and gets extra damping so contact jitter dies out. */
	restSpeed: 5,
	restSpin: 2,
	restDamping: 15,
	/** Safety cut-off, seconds of sim time. */
	maxSeconds: 20,
	/** Gap between consecutive throws, seconds. */
	throwInterval: 1.2,
	/** Sim steps per recorded keyframe (480 Hz / 16 = 30 keyframes per second). */
	keyframeEvery: 16,
	/** Eliminated dice free-fall to this depth (cm below the floor) and are then frozen. */
	fallDepth: 40,
	/** Throw origin: distance from centre and height above floor, cm. */
	startRadius: 26,
	startHeight: 6,
	/** Ranges drawn per throw. Aim point is uniform in a disc of `aimRadius` around the centre. */
	aimRadius: 6,
	speed: [25, 80],
	liftSpeed: [80, 220],
	maxSpin: 40
} as const;

/** How a die is thrown in a mixed-style version: a high soft lob or a gentle roll to the middle, or a low fast strike at
 *  a die already on the board. */
export type ThrowKind = "lob" | "drive" | "strike";

export interface ThrowStyle {
	/** Share of throws that are lobs and rolls to the middle; the rest are strikes. */
	lob: number;
	drive: number;
	/** Upward speed range per kind, cm/s: a flatter throw is a faster one. */
	lift: Record<ThrowKind, readonly [number, number]>;
	/** Half-width of the aiming error per kind: horizontal speed = the speed that lands on target x (1 ± error). */
	error: Record<ThrowKind, number>;
}

type Widen<T> = {
	readonly [K in keyof T]: T[K] extends string
		? string
		: T[K] extends number
			? number
			: T[K] extends readonly [number, number]
				? readonly [number, number]
				: T[K];
};

/** A physics version's numbers. `throwStyle` is set by versions that aim their throws (V2); V1 throws at random. */
export type PhysicsConfig = Widen<typeof PHYSICS_V1> & { readonly throwStyle?: ThrowStyle };

/**
 * V2 (never edit once published): a bigger die (a real D20 is about 2 cm across its corners), and throws that are aimed
 * instead of random: some lobs, some gentle rolls to the middle, some low fast strikes at a die on the board, so dice
 * collide often and one can knock another off the edge. The arena stays 20 cm so the score, face − distance, stays easy
 * to do in your head. Tuned on 800 same-seed rounds: a knock-out in about 15%, 0.35 dice a round lost on their own.
 */
export const PHYSICS_V2: PhysicsConfig = {
	...PHYSICS_V1,
	version: "physics-v2",
	diceRadius: 2,
	startRadius: 22,
	startHeight: 5,
	friction: 0.8,
	restitution: 0.15,
	throwStyle: {
		lob: 0.25,
		drive: 0.25,
		lift: { lob: [170, 290], drive: [100, 160], strike: [40, 100] },
		error: { lob: 0.15, drive: 0.08, strike: 0.08 }
	}
};
