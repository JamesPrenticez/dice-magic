// The single wire boundary (docs/ARCHITECTURE.md §7). Stores and components import only from here; the backend behind
// it is chosen once at load by GAME_MODE (README "Game modes"). Every adapter exposes the same typed helpers and only
// ever returns decimal-string money and the domain types. `connectRounds` is multi-only: the shared round is pushed.

import { GAME_MODE } from "@constants/config";

import * as multiplayer from "./multiplayer";
import * as stake from "./stake";

export { connectRounds } from "./multiplayer";
export { ApiError, setOnSessionExpired } from "./shared";
// Bet replay is Stake's RGS only (it needs no session, so there is no multi-mode equivalent).
export { getReplay } from "./stake";

const backend = GAME_MODE === "multi" ? multiplayer : stake;

export const { createSession, initSession, getCurrent, getBalance, placeBet, endRound } = backend;
export const { forceOutcome, simulateConditions, addFunds, resetBalance, resetSession, getDebugState } = backend;
