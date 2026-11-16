# Dice Magic — Build Plan

## Context

Dice Magic (`docs/DICE-MAGIC-SPEC.md`) is a shared-round casino game: 4 server-simulated D20s (red/green/blue/purple) are thrown into a 20 cm-radius arena (40 cm diameter) with no side walls. Score = upward face − distance from centre (cm). Players bet one colour at fixed odds. The repo is the `game-template` (Pixi 8 client, hand-rolled `node:http` server, per-player HTTP rounds, no Stake Engine, no websockets, no 3D/physics libs). Decisions made: **Three.js** renderer, **Stake Math SDK** books picked per bet (see Revision 2; the original shared websocket round is superseded), **custom fixed-step TS physics, server-only** (client plays back keyframes, never re-simulates).

Spec ordering is respected: physics → determinism → scoring → betting/settlement → visuals → polish.

## Open items to resolve early (spec §14, defaults proposed)

- Arena: radius 20 cm, **no side walls** (decided). The floor is a flat disc; a die rolls off the edge and is eliminated once its centre is beyond r = 20 cm. Eliminated dice are removed from collision (or simply fall and are frozen) and can never return. This overrides the spec's 10 cm radius and its "boundary deflects dice" line.
- Dice size: circumradius ~1.2 cm relative to the 40 cm arena. Throw power range must be calibrated so dice usually stay on the disc but can overshoot; starting positions sit outside the disc (e.g. r ≈ 26 cm) at 90° spacing.
- Odds/house edge: now set by the SDK optimiser through the lookup-table weights (Phase B), not a hand-set multiplier.
- Tie payout: joint winners each pay the fixed multiplier ÷ number of tied colours (keeps fixed odds, bounded liability). **Confirm.**
- Score precision: round to 1e-6 cm internally; tie = exact equality at that precision.
- Stake min/max: reuse `server/src/config.ts` limits.
- Stake Engine / RGS: Math SDK docs read; RNG ownership and verification still undocumented - see Revision 2 open items.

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

## Revision 2 — outcomes come from the Stake Math SDK (supersedes the shared round)

Decision: use the **Stake Math SDK** (<https://engineio.github.io/math-sdk/>) and its RGS model. Decided with the
owner: **per-bet rounds** (each bet is dealt its own pre-simulated round), not one shared global round.

**How it works.** The SDK is offline tooling, not a live server. A game produces a fixed set of pre-simulated rounds
("books"); the RGS picks one per bet by weight and pays `stake × payoutMultiplier`. Files per bet mode:

- `books_<mode>.jsonl.zst` — one JSON line per round: `id`, `events`, `payoutMultiplier` (integer, 100 = 1.0x).
- `lookUpTable_<mode>.csv` — headerless `simId, weight, payoutMultiplier`; the payout must equal the book's.
- `index.json` — `{ modes: [{ name, cost, events, weights }] }`, strictly validated.
- A Rust optimiser rebalances the weights to hit a target RTP/hit rate. **RTP is tuned in the weights**, not in a
  hand-set multiplier.

**What it means here.**

- Four bet modes, one per colour (`red|green|blue|purple`, `cost: 1.0`). A mode's book pays 3.80x if that colour wins
  alone, a split share on a tie, 1.0x (refund) if every die is eliminated, else 0.
- **Dice collisions are untouched.** A book is one complete four-dice round simulated offline by our `PHYSICS_V1`
  engine, collisions included; its `events` are the keyframes. The runtime replays them and never re-simulates.
- Physics stays TypeScript. A TS script generates N rounds offline; a thin Python game (`run_spin()` reads round _i_)
  feeds them through the SDK to emit the books, lookup tables and optimised weights.
- Dropped: the shared round loop, the websocket, the betting countdown, seed commit/reveal per round, clock-offset
  sync. Added: pick-a-book by weight at bet time, an active-round record so a reload resumes the replay.

**Open items (read before building):**

1. Read the remaining RGS docs (`rgs_docs/*`): exact `/wallet/play`, `/endround`, balance and error shapes. Money is
   integers with 6 decimals (`1000000` = 1.00) there; our wire uses decimal strings (ARCHITECTURE rule 6b) — decide
   whether the client wire adopts RGS shapes or the mock keeps its own.
2. Read `games/template/` and `repeat_info` (simulation acceptance) to fix the Python game layout.
3. The docs name the repo `StakeEngine/math-sdk`, the link we were given is `engineio/math-sdk` — confirm official.
4. The docs say nothing on RNG ownership or player verification. Keep `rng.ts` only to pick the sim id in the mock,
   and treat `/verify` as mock-only until Stake confirms.
5. Tie rule (split ÷ tied winners, integer-rounded multiplier) and all-eliminated refund: confirm with Stake.
6. Per-colour positional bias: each colour gets its own lookup table, so weights are tuned per colour to the same RTP.

## Phase A — Study and prototype the SDK

- Install Python ≥ 3.12 and Rust/cargo; clone the SDK into `math/` (or vendor it); run a sample game
  (`games/0_0_lines`) end to end to see books, lookup table, optimiser output.
- Read the open items above; record answers here.
- Throwaway spike: a `dice_magic` game whose `run_spin()` returns a hard-coded 4-dice round, to see the file formats.

## Phase B — Generate books from the physics

- `server/scripts/generate-rounds.ts`: run `simulate()` for N seeds (100k+), write `rounds.jsonl` (keyframes,
  per-die face/distance/score, winners). Deterministic from a fixed master seed.
- `math/games/dice_magic/`: `game_config.py` (4 `BetMode`s), `gamestate.py` (`run_spin()` loads round _i_ and sets the
  mode's `payoutMultiplier`), `run.py`. Output to `math/library/`; publish files copied to `server/data/`.
- Gate: the three files validate against the SDK's checks; per-mode RTP after optimisation within tolerance of the
  target; no colour's win rate is biased beyond what the weights correct.
- Replaces the old Phase 6 `pnpm simulate` calibration; `server/scripts/simulate-batch.ts` is deleted once this lands.

## Phase C — Mock RGS server

- Load `index.json`, the lookup tables and the books at boot (decompress `.zst`).
- `POST /api/game/play {stake, colour}`: validate, debit, pick a sim id by weight, store the active round on the
  session, return the book's `events`; `endround` (or auto-close) settles and credits `stake × payoutMultiplier`.
  Reuse `validateStake`, `money.ts`, session and operator code.
- `/api/game/current` returns balance + any unfinished round, so a reload resumes the replay.
- Delete `roundLoop.ts`, `ws.ts`, the shared-round wire types. Debug "force winner" picks a book where that colour wins.
- Tests: weighted pick matches the table, a bet cannot settle twice, loss pays 0, tie split, refund, resume.

## Phase D — Client rewiring

- `src/types/api.ts` and `src/api/index.ts` (still the only wire-aware file): per-bet play, no websocket.
- Stores: drop clock offset, socket state, countdown and phase push; `roundStore` holds the active round and its
  events. A bet starts playback immediately; results then end the round.
- `dice-scene`, playback and face table are reused as-is; they replay a book's keyframes from a local start time.
- HUD: colour buttons, stake, bet button, result. No countdown.

## Phase E — Hardening

- Update `CLAUDE.md`, `docs/ARCHITECTURE.md` (done in Revision 2), `server/openapi.yaml`.
- Playwright e2e (desktop-chrome): bet on a colour, replay plays, win pays the book's payout, loss pays 0, reload
  mid-round resumes. Replace the shared-round specs.
- Run the full verification list below.

## Superseded

Original Phase 3 (shared round loop + websocket), Phase 4 (WS client and stores) and Phase 6 (`pnpm simulate`
calibration) described the shared-round design that is now replaced by Phases A–E. Phases 1, 2 and 5 (physics, scoring,
Three.js scene) stand; their code is reused. Phase 7's Stake Engine item is now Phase A.

## Phase 5 — Three.js presentation — Day 4–5

- Add `three` dependency. New `src/components/dice-scene/` (Three canvas in a React component) replaces `PlaceholderScene`; register in the `scenes` map in `src/App.tsx`. Keep the Pixi shell/loading screen as-is.
- Arena: dark polished 20 cm-radius disc with no walls (dice visibly roll off and drop), gold edge ring flush with the surface, centre mark, fixed isometric camera, shadows.
- D20 meshes: `IcosahedronGeometry` with per-face number textures, 4 colour materials, face↔server-normal mapping verified by a test that the displayed top face equals the server's.
- Playback: `useFrame` interpolates server keyframes (slerp quaternions); driven by server timestamps for sync. Throw-order announcement, then result: face/distance/score labels, winner highlight, eliminated marker.
- HUD in DOM: round number, countdown, 4 colour buttons, stake input, potential payout, results (extend `src/components/bottom-bar/`). Replace `result-modal` and the `PRESENT_MS` timer in `App.tsx` with the WS-driven sequence ending in `land()`.
- Assets in `src/assets/` and `src/constants/manifest.ts`.

## Verification

```
pnpm lint
pnpm exec tsc --noEmit
pnpm exec vitest run --coverage      # ≥80%
pnpm test:server                     # physics determinism, book picking, settlement
pnpm build
pnpm e2e:test --project=desktop-chrome
```

Plus: regenerate the books (Phase B) and confirm the SDK's validation and per-mode RTP.

## Risks

- Convex-polyhedron contact and resting stability in custom physics is the main schedule risk: timebox Phase 1; fallback is the deterministic Rapier build (swap behind `simulate()`).
- Python + Rust toolchain is new to this repo; the SDK is a build-time dependency only.
- Pre-generated books are a finite set: more rounds means more variety but bigger files (4 modes × N books).
