// The numbers the game info screen states about the odds. They are a hand-written mirror of what the Math SDK publishes
// (math/games/dice_magic -> server/data), because Stake's game information is front-end text and the RGS has no
// endpoint that returns them. `server/src/rules.test.ts` fails if they drift from the published odds and lookup tables.
// No imports and no aliases: that test loads this file straight from the server.

/** Return to player of every colour's bet mode, in percent. */
export const RTP_PERCENT = 95;

/** What a winning colour pays, as a multiple of the stake, by how many colours tied for the highest score. */
export const WIN_PAYOUTS: Readonly<Record<number, number>> = { 1: 3.8, 2: 1.9, 3: 1.27, 4: 0.95 };

/** Paid when every die is eliminated: the stake back. */
export const REFUND_MULTIPLIER = 1;

/** The most a bet can pay, as a multiple of the stake (a colour that wins alone). */
export const MAX_WIN_MULTIPLIER = 3.8;

/** Every colour is its own bet mode, and a bet costs the stake times this, whichever colour is picked. */
export const COST_MULTIPLIER = 1;
