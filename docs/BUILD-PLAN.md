# Dice Magic — Build Plan

## Context

Dice Magic (`docs/DICE-MAGIC-SPEC.md`) is a shared-round casino game: 4 server-simulated D20s (red/green/blue/purple) are thrown into a 20 cm-radius arena (40 cm diameter) with no side walls. Score = upward face − distance from centre (cm). Players bet one colour at fixed odds. The repo is the `game-template` (Pixi 8 client, hand-rolled `node:http` server, per-player HTTP rounds, no Stake Engine, no websockets, no 3D/physics libs). Decisions made: **Three.js** renderer, **Stake Math SDK** books picked per bet (see Revision 2) for single player, and the original shared websocket round restored as the multiplayer mode (see Revision 3), **custom fixed-step TS physics, server-only** (client plays back keyframes, never re-simulates).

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

1. ~~RGS shapes~~ **Answered (Phase A).** In production Stake hosts our static frontend and runs the RGS itself; our
   `server/` never runs live. The frontend reads `sessionID`, `rgs_url`, `lang`, `device` from its URL and calls
   `POST {rgs_url}/wallet/authenticate | /wallet/balance | /wallet/play | /wallet/end-round` (and optionally
   `/bet/event` to save in-round progress). Money is integers with 6 decimals (`1000000` = 1.00). `/wallet/play`
   takes `{ sessionID, amount, mode }` and returns `{ balance: { amount, currency }, round }`; the `round` carries
   `payoutMultiplier` and `state` (the book's events). `/wallet/authenticate` also returns `config` (`minBet`,
   `maxBet`, `stepBet`, `betLevels`) and the active `round` to resume. Errors are `ERR_VAL`, `ERR_IPB`, `ERR_IS`,
   `ERR_ATE`, `ERR_GLE`, `ERR_LOC`, `ERR_GEN`, `ERR_MAINTENANCE`. The `round` object's full shape is not documented
   beyond the sample frontend (`docs/simple_example/app_svelte.txt`); confirm with a real RGS response.
   **Consequence (needs a decision, see below):** the client should speak this API directly, so our own session,
   operator-HMAC launch and decimal-string wire are replaced, and `server/` shrinks to a local mock RGS.
2. ~~Python game layout~~ **Answered.** The nearest sample is `games/fifty_fifty`. A game is `game_config.py`
   (`GameConfig` with `bet_modes`, `wincap` = max multiplier), `gamestate.py` (`run_spin(sim)` builds one book with
   `book.add_event`, `win_manager.update_spinwin`, `evaluate_finalwin`, `imprint_wins`) and `run.py`
   (`create_books(...)`, `generate_configs(...)`). A round repeats until it meets the mode's `win_criteria`;
   that is how quotas are enforced. Sim ids and the lookup table start at **0** and weights start at 1.
3. ~~Repo name~~ **Answered.** `requirements.txt` pins `github.com/StakeEngine/math-sdk`; the `engineio` URL we cloned
   works and has the same code. Treat `StakeEngine` as the canonical org.
4. The docs say nothing on RNG ownership or player verification. Since the RGS picks the sim id, **we likely need
   no seeds, commit/reveal or `/verify` at all** in production; keep `rng.ts` only to pick a sim id in the mock.
5. Tie rule (split ÷ tied winners, integer-rounded multiplier) and all-eliminated refund: confirm with Stake.
6. Per-colour positional bias: each colour gets its own lookup table, so weights are tuned per colour to the same RTP.

## Phase A — Study and prototype the SDK (done)

- Python 3.13, cargo 1.99 present. SDK cloned to `../math-sdk` (outside this repo, venv in `env/`), `games/fifty_fifty`
  run end to end: 100 books, `index.json`, `lookUpTable_base_0.csv`, `books_base.jsonl.zst`, plus `config.json`
  with SHA-256 hashes. The Rust optimiser has not been run yet (needed in Phase B).
- A book line looks like `{"id":0,"payoutMultiplier":200,"events":[{"index":0,"type":"winInfo",...},
{"index":1,"type":"finalWin","amount":200}],"criteria":"basegame","baseGameWins":2.0,"freeGameWins":0.0}`.

## Phase B — Generate books from the physics (done)

- `server/scripts/generate-rounds.ts` (`pnpm math:rounds`): runs `PHYSICS_V1` for round ids 0..N-1 from a fixed master
  seed on a worker pool, one `rounds/<id>.json` each (~30 KB). 5,000 rounds take ~2 min on 16 cores.
- `math/` is a trimmed vendored copy of the SDK (MIT; `math/SDK_VERSION` pins the commit) with our game in
  `math/games/dice_magic/`: `game_config.py` (four `BetMode`s, **the odds**: 3.8x, tie split, 1x refund),
  `gamestate.py` (`run_spin(sim)` loads round _sim_ and pays it for the mode's colour), `run.py` (`pnpm math:books`).
- RTP: `run.py` reweights each colour's lookup table in closed form so RTP is exactly 95%: one factor on the paying
  rounds. We do **not** run the SDK's Rust optimiser; it solves problems with many win bands and this game has one.
  Measured at 5,000 rounds the factors are 0.975–1.043, i.e. they only correct sampling noise. An earlier 100k-round
  physics batch found the four colours win equally often (24.8–25.1%), so there is no positional bias to correct.
- Output: `math/games/dice_magic/library/publish_files/` copied to `server/data/` (75 MB; generated, gitignored).
  `config.json` hashes are computed after the tuning so they match.
- `server/src/books.ts` loads a mode on first use (~0.3 s), indexes line offsets and parses only the picked book
  (~0.2 ms/pick); every pick checks the lookup row's payout equals the book's. `rgs.ts` now pays the book's
  `payoutMultiplier`; the server holds no odds. The debug forced winner keeps drawing until a book where that colour
  wins alone.
- Measured against the real files: empirical RTP over 20,000 picks is 0.949–0.957 per colour.
- `server/scripts/simulate-batch.ts` is deleted (done).

## Phase C — Mock RGS server

**Done.** `server/src/routes/rgs.ts` speaks Stake's wallet API: `POST /wallet/authenticate`, `/wallet/balance`,
`/wallet/play {sessionID, amount, mode}`, `/wallet/end-round`, `/bet/event`. Integer 6-decimal money, mode = colour,
`ERR_*` error codes, a paying round waits for end-round, a losing one closes itself, authenticate returns the active
round so a reload resumes. Outcomes are picked by weight from the SDK books (`books.ts`); the debug forced winner picks
books that colour wins alone. The session ID is the token from `POST /api/session` (the dev launch). The old
`/api/game/*`, `/api/seed/*`, `roundLoop.ts`, `ws.ts`, `seeds.ts`, `constants.ts` and the `ws` dependency are deleted.
Tests: `routes/rgs.test.ts` and `books.test.ts` (against small fixture books from `test-books.ts`).

Unconfirmed against a real RGS: the `round` field names, the error body, and whether `payoutMultiplier` is decimal
(assumed) or the book's integer. Left in place: the HMAC operator launch behind `/api/session` and
`/api/session/refresh` (template leftovers; harmless, delete if they get in the way).

## Phase D — Client rewiring (done)

- `src/types/api.ts` and `src/api/index.ts` (still the only wire-aware file) speak `/wallet/*`: `sessionID` from the URL
  (`?sessionID=&rgs_url=`) or the dev mint, integer money converted to decimal strings at the boundary, no websocket.
- `roundStore` holds the dealt round plus its local replay start and a `finished` flag. `utils/playback.ts` runs the
  timeline (2 s announcement, then the keyframes, then results); `StoreSync` calls `end-round` when it ends;
  `roundRecovery` replays an unpaid round after a reload. Dropped: clock offset, countdown, phase push, sockets.
- HUD: announced throwing order, "your bet" (stake and colour only, no spoiler), then winner, scoreboard and result.
  Bet controls lock from the bet until the round is settled.
- Tests rewritten (vitest and e2e); e2e: win, loss, a second bet, reload mid-round, all on `desktop-chrome`.

## Phase E — Hardening

- Done: `CLAUDE.md`, `docs/ARCHITECTURE.md`, README, `NEW_GAME.md`, `server/openapi.yaml`, e2e specs, the verification list.
- Left: confirm the unconfirmed RGS details with Stake (above); the size and memory questions in Risks; whether to keep
  or drop the HMAC operator launch; run the e2e on Firefox, Safari and the mobile projects; the manual check of the
  real flow in a browser.

## Revision 3 — two modes: single player on Stake, multiplayer on our own RGS

Decision (owner): keep the custom backend. **Single player** talks to Stake's RGS (Revision 2, unchanged). **Multiplayer**
is the original shared round, hosted by us. Both run the same client codebase and the same server codebase, picked by a
flag on each side (README "Game modes"). Multiplayer was last implemented in the `multiplayer-v0` tag (`f23a0bd`).

- **Mode flag.** `VITE_GAME_MODE=single|multi` (client, read at build time) and `SERVER_MODE=single|multi` (server, read
  at start); default `single`, anything else is an error. `.env.multi` sets both and is what `pnpm dev:multi`,
  `pnpm build:multi` (into `dist-multi/`) and `pnpm e2e:multi` load. Three servers result: Stake RGS and the mock of it
  (`single`), and the multiplayer RGS (`multi`).
- **Phase F — client (done).** `src/api/index.ts` is a facade over two adapters: `stake.ts` (the Phase D client) and
  `multiplayer.ts` (HTTP + the round websocket with reconnect backoff). The HTTP helper and the debug-dock calls are
  shared (`shared.ts`, `debug.ts`). A shared-round snapshot is mapped (`utils/sharedRound.ts`) to the same `Round` the
  scene replays, so the scene, playback and scoreboard are untouched. `sharedRoundStore` holds the server clock, phase
  and the player's bet; `roundController.applyRoundMessage` follows each push. The betting window shows a countdown
  on the server's clock and unlocks the bet controls only then.
- **Spectators (decided).** A player who did not bet watches the same replay: the `Round` bet fields are optional, the
  HUD says "You are watching this round", and there is no win/loss banner or sound for them. A late joiner lands
  mid-round as a spectator.
- **Phase G — server (done).** The old round loop, websocket, `/api/game/*` and `/api/seed/*` routes live in
  `server/src/multiplayer/` as their own module. It shares the router, sessions, wallet, RNG, physics, debug controls
  and `odds.ts` with the Stake mock; `index.ts` loads only the chosen game (`multi` needs no books, only `odds.json`).
  `reset-session` runs each module's `onDebugReset` hook. `ws` is a dependency again.
- **Phase H — SDK odds (done).** The multiplayer server had a hand-set `WIN_MULTIPLIER = "3.80"`. It now pays from
  `server/data/odds.json`, which `math/games/dice_magic/run.py` writes by calling the same `payout_multiplier` that
  prices the books: the multiple per number of tied winners (`{1: 3.8, 2: 1.9, 3: 1.27, 4: 0.95}`) and the refund. The
  odds are still `WIN_MULTIPLIER` in `game_config.py` and nowhere else. `pnpm math:books` is therefore needed for
  `multi` too, and the server refuses to start without it. A test checks the fixture odds against the published file.
- **Docs and tests.** `server/openapi.yaml` documents both modes (tags `wallet`, `game`, `seed`, plus `/ws`); 94 server
  tests; client tests for the adapter, the mapper, the push handling and the spectator HUD; `e2e/multi/` (a bettor and
  a spectator on the same round, `pnpm e2e:multi`).
- **Phase I — mode switch for staging (done).** One client build and one server serve both games for stakeholder
  testing. `VITE_MODE_TOGGLE=true` shows a Single player / Multiplayer switch (`components/mode-switch`); choosing a mode
  saves it in `localStorage` and reloads into it, and `?mode=` links straight into one. The gate is the env flag: without
  it the build is fixed to `VITE_GAME_MODE`, renders no switch and never reads the URL or storage, which is the Stake
  build. `SERVER_MODE=both` hosts both games on one server; the two adapters share one stored session key, so the wallet
  is the same across the switch. `.env.staging` with `pnpm dev:staging`, `build:staging` and `e2e:staging` run it.
  Later, single player moves to Stake's RGS while multiplayer stays ours: the client then needs a base URL per mode, and
  the switch stays out of any Stake-launched build (Stake's rules on that are unchecked).
- **Left.** Run `e2e:multi` and `e2e:staging` on Firefox, Safari and the mobile projects; multiplayer RTP is accepted
  as it is (see Risks); `docs/ARCHITECTURE.md` still describes single player only.

## Backlog — Stake Engine launch prep (single player only)

Multiplayer runs on our own RGS and stays off Stake. Not started; in order. Check every Stake-side detail against
Stake Engine's current docs, since none of it is confirmed from this repo.

1. **Confirm the RGS details** listed under Phase C against Stake's real RGS or docs: the `round` field names, the
   error body, and whether `payoutMultiplier` is decimal or the book's integer. Everything below depends on this.
2. **Launch params.** Stake loads the front end in an iframe with `sessionID`, `rgs_url`, `lang` and `currency`. The
   client reads `sessionID` and `rgs_url`; check it also handles `lang` and `currency`, and that all API calls go to
   `rgs_url` rather than our own server.
3. **Stake-only bundle.** Build with `VITE_GAME_MODE=single`, no mode toggle, and drop the HMAC `/api/session`
   leftovers and the multiplayer code. Stake serves static files only, so no backend ships.
4. **Math package check.** `math/games/dice_magic/library/publish_files/` (`index.json`, books, lookup tables,
   `config.json` hashes) against Stake's expected format, validator and per-mode RTP, plus their size limits (~75 MB now).
5. **Upload and test** the math files and the front-end build in Stake's portal and test environment.
6. **Remaining checks.** e2e on Firefox, Safari and the mobile projects; a manual browser pass of the full flow; Stake's
   rules on RTP, assets, game-ID naming and compliance.
7. **Submit** for Stake's review and approval.

## Superseded

Original Phase 3 (shared round loop + websocket), Phase 4 (WS client and stores) and Phase 6 (`pnpm simulate`
calibration) described the shared-round design that Revision 2 replaced and Revision 3 brought back as the multiplayer
mode (Phases F–H). Phases 1, 2 and 5 (physics, scoring,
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
pnpm test:server                     # physics determinism, book picking, settlement, both game modules
pnpm build
pnpm e2e:test --project=desktop-chrome
pnpm e2e:multi --project=desktop-chrome   # multiplayer: needs `pnpm math:books` for odds.json
pnpm e2e:staging --project=desktop-chrome # the mode switch: one client and one server for both games
```

Plus: regenerate the books (Phase B) and confirm the SDK's validation and per-mode RTP.

## Risks

- Convex-polyhedron contact and resting stability in custom physics is the main schedule risk: timebox Phase 1; fallback is the deterministic Rapier build (swap behind `simulate()`).
- Python + Rust toolchain is new to this repo; the SDK is a build-time dependency only.
- Pre-generated books are a finite set: more rounds means more variety but bigger files (4 modes × N books).
- Size: 5,000 rounds are 75 MB published and ~860 MB of server memory once all four modes are loaded (each mode holds
  its own ~150 MB of decompressed text). Fixes if it bites: fewer rounds, fewer keyframes (30 Hz now), or share one
  events file across modes. Stake's upload size limit is unknown.
- Only 5,000 rounds: a player can see a repeat. Raise N (`pnpm math:rounds --rounds`) once the size question is settled.
- Multiplayer RTP is not 95%. The single-player books reach it by reweighting each colour's lookup table, which a shared
  round cannot do. Paying the SDK's multiples on raw physics gives, per colour over the 5,000 generated rounds: red
  92.0%, green 96.8%, blue 94.9%, purple 96.3% (mean ~95.0%), so the dice favour some colours. Fixing it means
  balancing the throw (start positions or order), per-colour multiples, or accepting it. Accepted for now (owner).
