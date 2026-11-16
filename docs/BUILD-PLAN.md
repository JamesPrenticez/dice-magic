# Dice Magic — Build Plan

## Context

Dice Magic (`docs/DICE-MAGIC-SPEC.md`) is a shared-round casino game: 4 server-simulated D20s (red/green/blue/purple) are thrown into a 20 cm-radius arena (40 cm diameter) with no side walls. Score = upward face − distance from centre (cm). Players bet one colour at fixed odds. The repo is the `game-template` (Pixi 8 client, hand-rolled `node:http` server, per-player HTTP rounds, no Stake Engine, no websockets, no 3D/physics libs). Decisions made: **Three.js** renderer, **websockets** for the shared round, **custom fixed-step TS physics, server-only** (client plays back keyframes, never re-simulates).

Spec ordering is respected: physics → determinism → scoring → betting/settlement → visuals → polish.

## Open items to resolve early (spec §14, defaults proposed)

- Arena: radius 20 cm, **no side walls** (decided). The floor is a flat disc; a die rolls off the edge and is eliminated once its centre is beyond r = 20 cm. Eliminated dice are removed from collision (or simply fall and are frozen) and can never return. This overrides the spec's 10 cm radius and its "boundary deflects dice" line.
- Dice size: circumradius ~1.2 cm relative to the 40 cm arena. Throw power range must be calibrated so dice usually stay on the disc but can overshoot; starting positions sit outside the disc (e.g. r ≈ 26 cm) at 90° spacing.
- Odds/house edge: derive from simulated win/tie stats (Phase 6), not guessed. Configurable multiplier in `server/src/constants.ts`.
- Tie payout: joint winners each pay the fixed multiplier ÷ number of tied colours (keeps fixed odds, bounded liability). **Confirm.**
- Score precision: round to 1e-6 cm internally; tie = exact equality at that precision.
- Stake min/max: reuse `server/src/config.ts` limits.
- Stake Engine API: not in repo; spec requires its real provably-fair protocol. Get the docs; until then keep the template's `seeds.ts`/`rng.ts` HMAC scheme behind one interface.

## Phase 1 — Physics prototype (server, no UI) — spec Day 1–2

New dir `server/src/sim/` (pure TS, no I/O):

- `d20.ts`: icosahedron vertices/faces, standard numbering (opposites sum to 21), face normals, inertia tensor, `topFace(orientation)`.
- `config.ts`: versioned `PHYSICS_V1` (gravity, friction, restitution, mass, dt = 1/240 s, settle thresholds/duration, max sim time, throw ranges).
- `world.ts`: fixed-step semi-implicit Euler, quaternion rotation, floor contact (flat disc, no wall; elimination when centre r > 20 cm), convex-hull SAT/GJK dice-dice contact with sequential impulses in a fixed (index-ordered) iteration. Settle detection, elimination, max-duration cutoff.
- `throws.ts`: draw order + per-dice parameters (power, angle, spin, orientation) from the existing `byteStream` in `server/src/rng.ts` (`shuffle`, `rollInt`); fixed start positions at 90° spacing.
- `simulate.ts`: `simulate(serverSeed, clientSeed, nonce, config) → { order, throws, keyframes, final[] }`.
- Determinism: same-process fixed-step float64, no `Math.random`, no iteration over unordered collections, results quantised (e.g. 1e-6) before scoring. Verifier = the same code (spec allows this).
- Tests (`node --test`, colocated): face map/opposites, resting face detection, dice cannot tunnel through the floor or each other, a die rolling past r = 20 cm is eliminated and stays eliminated, same seed ⇒ identical output, different nonce ⇒ different, always terminates, elimination.

**Gate:** do not proceed until determinism and stability pass over thousands of rounds.

## Phase 2 — Scoring, outcome, verification — Day 3

- `server/src/rounds.ts`: replace `rollRound`/`Outcome{multiplier}` with `Outcome { order, throws, keyframes, dice[{colour,face,distance,eliminated,score}], winners[] }`; keep `rollRound` pure in `(serverSeed, clientSeed, nonce)`.
- Score = face − distance; eliminated excluded; ties = joint winners.
- `POST /api/game/verify` replays `simulate` and compares; response includes physics version, seeds, throw params, finals, winners (spec §6 list).
- Update `server/openapi.yaml` with the routes.

## Phase 3 — Shared round engine + betting + settlement — Day 5–6 (server part)

- `server/src/roundLoop.ts`: single global state machine `BettingOpen(10s) → BettingLocked → Simulating → Playing → Settling → Results → next`. Simulation runs at lock (seed committed before the window opens, revealed after). Total ~20–30 s.
- `server/src/ws.ts`: websocket endpoint on the existing HTTP server (add `ws` dependency — justified: no WS in node:http). Broadcasts `state` (round id, phase, countdown deadline as server timestamp, seed commitment), `result` (keyframes + outcome) and `settled`. Reconnect ⇒ immediate current-state snapshot (+ keyframes with elapsed offset so late joiners sync).
- Bets: keep the `POST /api/game/play` envelope; `start` carries `{ stake, colour }`. Validate: phase is BettingOpen, one colour per player per round, stake limits, balance (reuse `validateStake` in `routes/game.ts`, `money.ts` integer cents). Allow changing the colour before lock (cancel/replace in a single idempotent op).
- Settlement runs once per round for all bets (idempotency per `bet.id`, reusing §31 behaviour); payout = stake × multiplier (÷ tied winners). Disconnects don't affect settlement.
- Update `debug.ts`/`debug-state.ts` `ForcedOutcome` to force a winner/tie.
- Tests: bet after lock rejected, one colour, double settle can't pay twice, tie payout, loser pays 0, reconnect gets snapshot.

## Phase 4 — Client wire + stores — Day 5

- `src/types/api.ts`: `StartMessage {stake, colour}`, `Outcome`, WS message types.
- `src/api/index.ts` stays the only wire-aware file; add a WS client there.
- Stores: `roundStore` gains `phase`, `deadline`, `order`, `outcome`; `betStore` gains `colour`; `roundRecovery.ts` resumes from the WS snapshot. Cross-store effects in `StoreSync.tsx`.
- Client holds no odds (§37): potential payout comes from the server.

## Phase 5 — Three.js presentation — Day 4–5

- Add `three` dependency. New `src/components/dice-scene/` (Three canvas in a React component) replaces `PlaceholderScene`; register in the `scenes` map in `src/App.tsx`. Keep the Pixi shell/loading screen as-is.
- Arena: dark polished 20 cm-radius disc with no walls (dice visibly roll off and drop), gold edge ring flush with the surface, centre mark, fixed isometric camera, shadows.
- D20 meshes: `IcosahedronGeometry` with per-face number textures, 4 colour materials, face↔server-normal mapping verified by a test that the displayed top face equals the server's.
- Playback: `useFrame` interpolates server keyframes (slerp quaternions); driven by server timestamps for sync. Throw-order announcement, then result: face/distance/score labels, winner highlight, eliminated marker.
- HUD in DOM: round number, countdown, 4 colour buttons, stake input, potential payout, results (extend `src/components/bottom-bar/`). Replace `result-modal` and the `PRESENT_MS` timer in `App.tsx` with the WS-driven sequence ending in `land()`.
- Assets in `src/assets/` and `src/constants/manifest.ts`.

## Phase 6 — Statistics & tuning — Day 6

- `server/scripts/simulate-batch.ts`: 100k rounds → win % per colour, avg face/distance/score, elimination and tie frequency, score distribution, payout distribution, simulated RTP.
- Calibrate physics ranges and the multiplier/tie rule from the result; set `TARGET_RTP` in `server/src/rounds.test.ts`. Throw/dice positions are fixed, so check for positional bias between colours.

## Phase 7 — Hardening — Day 7

- Update `CLAUDE.md`/`docs/ARCHITECTURE.md` (rounds are shared and WS-driven), `docs/NEW_GAME.md` unaffected.
- Rename: `GAME_ID`/`GAME_TITLE`, `package.json` name, `index.html`, `server/openapi.yaml`.
- Playwright e2e (desktop-chrome locally): bet on a colour, countdown locks betting, result renders winner, reload mid-round resumes. Per repo rule, e2e specs are required for the betting flow.
- Stake Engine compliance: swap in the real RGS/provably-fair integration once docs are available.

## Verification

```
pnpm lint
pnpm exec tsc --noEmit
pnpm exec vitest run --coverage      # ≥80%
pnpm test:server                     # physics determinism, betting, settlement
pnpm build
pnpm e2e:test --project=desktop-chrome
```

Plus: run the batch simulator (Phase 6), and manually watch two browser tabs to confirm identical, synchronised rounds.

## Risks

- Convex-polyhedron contact and resting stability in custom physics is the main schedule risk: timebox Phase 1; fallback is the deterministic Rapier build (swap behind `simulate()`).
- Stake Engine protocol unknown; isolate seed/commitment code behind one module.
- WS on the hand-rolled HTTP server adds infrastructure beyond the 7-day estimate.
