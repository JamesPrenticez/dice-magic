// Placeholder game math — replace per game (docs/NEW_GAME.md). Server-only: the odds never cross the wire.
// A round pays stake × one multiplier drawn from this table; weights are integers (rng.rollWeighted).

export const OUTCOMES = [
	{ multiplier: "0.00", weight: 450 },
	{ multiplier: "0.50", weight: 200 },
	{ multiplier: "1.00", weight: 160 },
	{ multiplier: "2.00", weight: 150 },
	{ multiplier: "10.00", weight: 40 }
] as const;

export const MULTIPLIERS: readonly string[] = OUTCOMES.map(o => o.multiplier);

/** Expected return per unit staked — keep this at the game's target RTP when retuning the table. */
export const RTP =
	OUTCOMES.reduce((sum, o) => sum + Number(o.multiplier) * o.weight, 0) / OUTCOMES.reduce((s, o) => s + o.weight, 0);

// --- Dice Magic ---

/**
 * Fixed payout multiplier for a winning colour, a decimal string (stake × this). Placeholder until the Phase 6 batch
 * simulation fixes the real house edge — never hard-code odds anywhere else, and never send them to the client (§37).
 */
export const WIN_MULTIPLIER = "3.80";
