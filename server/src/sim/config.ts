// Versioned physics configuration (DICE-MAGIC-SPEC §6, §10). Units: cm, seconds, mass 1, z up, arena centred on the
// origin with the floor at z = 0. A published round must always be replayed with the config named by its `version`;
// change any value here and you must add a new PHYSICS_V2 rather than edit V1.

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

export type PhysicsConfig = typeof PHYSICS_V1;
