// The numbers the game info screen states about the odds. They are a hand-written mirror of what the Math SDK publishes
// (math/games/dice_magic -> server/data), because Stake's game information is front-end text and the RGS has no
// endpoint that returns them. `server/src/rules.test.ts` fails if they drift from the published odds and lookup tables.
// No imports and no aliases: that test loads this file straight from the server.

/** Return to player of every colour's bet mode, in percent. */
export const RTP_PERCENT = 96.3;

/** What a winning die pays, as a multiple of the stake, when its colour wins alone. Tied winners split it equally. */
export const WIN_PAYOUTS = { base: 3.22, twenty: 5, bullseye: 7, max: 50 } as const;

/** A die whose centre rests this close to the centre of the arena (cm, the edge included) is in the bullseye. */
export const BULLSEYE_RADIUS_CM = 2;

/** Paid when every die is eliminated: the stake back. */
export const REFUND_MULTIPLIER = 1;

/** The most a bet can pay, as a multiple of the stake: a 20 inside the bullseye. */
export const MAX_WIN_MULTIPLIER = WIN_PAYOUTS.max;

/** Every colour is its own bet mode, and a bet costs the stake times this, whichever colour is picked. */
export const COST_MULTIPLIER = 1;
