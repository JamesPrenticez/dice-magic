// The single wire boundary (docs/ARCHITECTURE.md §7). Stores and components import only from here; the backend behind
// it is chosen once by VITE_GAME_MODE (README "Game modes"). Every adapter exposes the same typed helpers and only
// ever returns decimal-string money and the `Round` domain type.

import { GAME_MODE } from "@constants/config";

import * as stake from "./stake";

export { ApiError, setOnSessionExpired } from "./shared";

// The multiplayer adapter is not built yet: fail loudly rather than quietly run single player under a multi flag.
if (GAME_MODE === "multi") throw new Error('VITE_GAME_MODE="multi" is not implemented yet');

export const { createSession, initSession, getCurrent, getBalance, placeBet, endRound } = stake;
export const { forceOutcome, simulateConditions, addFunds, resetBalance, resetSession, getDebugState } = stake;
