// Dice Magic game math. Server-only: the odds never cross the wire (§37).

/**
 * Fixed payout multiplier for a winning colour, a decimal string (stake × this). Placeholder until the Phase 6 batch
 * simulation fixes the real house edge — never hard-code odds anywhere else.
 */
export const WIN_MULTIPLIER = "3.80";
