# Architecture

Dice Magic is a **server-authoritative gambling game** with a thin presentation client. Each bet is dealt one
pre-simulated four-dice round - a "book" generated offline by our physics and published through the **Stake Math SDK**
(§42) - and the client replays it (see §9). The central principle:

> **The client presents. The server decides.**

Section numbers are stable: code comments cite them (`§30`), and a game that copies this template keeps the
numbering and appends its own sections after §41 rather than renumbering. §19–§29 are left free on purpose — the
original game used them for its presentation systems (camera, scenes, extraction, audio…); a new game documents
its own there.

## 1. Goals

- Authoritative server-side maths: RNG, outcome, payout, balance, sessions
- A mock server with the real API contract, so the client never knows which server it talks to
- Deterministic, reproducible development outcomes; provably-fair production ones
- Presentation that can change without touching the maths, and the reverse
- Domain logic testable without rendering

## 2. Trust boundary

The client is an **untrusted presentation layer**; the server is the **source of truth**. The client is never
authoritative for balance, bet validity, RNG, outcome, payout, round completion or session validity. It controls UI,
animation, rendering, audio and timing — and none of that may alter the mathematical result.

## 3. High-level

```text
 PLAYER → CLIENT (React UI, Three.js arena, audio) ⇄ HTTP API → GAME SERVER / RGS (sessions, bets, picks a book by
                                                                weight, settlement, balance)
                                                                      ↑ loads
   OFFLINE: physics sim (server/src/sim) → rounds → Stake Math SDK → books + lookup tables + index.json
```

In production Stake hosts the static client and runs the RGS itself; our `server/` never runs live. In development the
game server is the **mock RGS** in `server/`: Stake's wallet API, real bet validation, weighted picking from the real
Math SDK books, real payout arithmetic, and test controls. It reproduces the _interface and behaviour_ of the
production RGS; it does not move gambling logic into the client.

## 4. Structure

There is no shared package and no `src/client` / `src/server` split. The client is the Animo-standard `src/` tree —
nine closed directories organised by _what a file is_ (`.claude/docs/ANIMO.md`). The mock server is the sibling
`server/` directory. The only "shared" code is the wire-type file the client owns (`src/types/api.ts`), which the
server mirrors by hand.

```text
src/
├── api/          HTTP client — the ONLY file that knows the wire envelope (§7)
├── assets/       images, fonts, audio imported by code
├── components/   one directory per component, tests colocated
│   ├── system/   headless controllers and sync components: StoreSync, AudioSync, round/debug controllers
│   └── …         bottom-bar, round-hud, dice-scene (Three.js), loading-screen, debug-dock, …
├── constants/    config (GAME_ID, GAME_TITLE, API_BASE_URL), asset manifest
├── game-ui/      the vendored UI kit and its design tokens (@game-ui)
├── hooks/        custom hooks
├── stores/       Zustand presentation state
├── styles/       global CSS and tokens
├── types/api.ts  the wire contract (§5)
└── utils/        pure helpers
server/src/       index, http (router), books (Math SDK books, weighted pick), rounds (scoring), sim/ (deterministic
                  physics), config, sessions, operator-auth, rng, money, debug-state, routes/{rgs,session,operator,debug,docs}
server/scripts/   generate-rounds (physics → rounds for the Math SDK)
server/data/      generated, committed (Render deploys it as-is): the SDK's published books, lookup tables and index.json (§42)
math/             the vendored Stake Math SDK plus our game, games/dice_magic (§42)
```

Imports use the `@api`, `@components`, `@stores`… bucket aliases (`tsconfig.json` and `vite.config.js` must agree);
`./` for siblings; `../` is an ESLint error inside `src/`.

## 5. Wire contract

The wire is **Stake's RGS wallet API**, so the client runs unchanged against the real thing. Rounds are **per bet**;
every request body carries the `sessionID`:

```text
POST /wallet/authenticate   balance, bet limits and levels, and the unpaid round to resume (a reload replays it, §30)
POST /wallet/balance        authoritative live balance
POST /wallet/play           { amount, mode }: debit the stake, pick a book for that colour by weight, return its round
POST /wallet/end-round      end the active round, which pays it (a losing round closes itself at play)
POST /bet/event             save in-round progress (the mock stores it; the client does not use it yet)
```

The colour is the SDK bet mode. A `round` is `{ betID, mode, amount, payoutMultiplier, payout, active, state }`, where
`state` is the book's events: a `diceRound` (throwing order, per-die results, winners, the keyframes) and a `finalWin`.
There is no websocket and no shared clock.

Rules: **money on the wire is an integer with six decimals** (`1000000` = 1.00), converted to the client's decimal
strings (`"1.00"`) only inside `src/api`; failures are a non-2xx with `{ error: "ERR_*", message }` (`ERR_VAL` any invalid
request, including an unknown or unauthenticated session, a bad amount and a round already active; `ERR_IPB`
insufficient balance; `ERR_GLE` gambling limits; `ERR_ACT` 429 retry shortly; `ERR_GEN` server; and a bodiless 423 on
`/wallet/play` when bets are paused). The client's
types are in `src/types/api.ts`; `server/openapi.yaml` (Swagger UI at `GET /docs`) is the human-readable contract.
Both are kept in step by hand — a change to a route or a wire shape updates both in the same commit. The shapes
are Stake's published ones (`docs/STAKE-LAUNCH-TEMP-PLAN.md` §1): `payoutMultiplier` is the decimal multiplier.

## 6. Player session

A session is established before play and holds the authoritative player state: the `sessionID`, `currency`, `balance`.
Stake launches the game with `?sessionID=…&rgs_url=…` in the URL; in dev the mock mints a session (§35). The client
caches the ID; the server remains authoritative.

## 7. Client API layer

`src/api/index.ts` is the **only** file in `src/` that knows the RGS shapes (integer money, `mode`, `state` events), the
URLs or `fetch`. It owns session bootstrap, the stale-session handling, and the adapters that turn an RGS round into the
domain `Round` and micro-units into decimal strings. Everything else calls plain typed functions —
`api.placeBet({ stake, colour })`, `api.endRound()`, `api.getBalance()`, `api.getCurrent()` — and never sees a wire
shape. One `/wallet/play` request is allowed in flight at a time.

## 8. Server API

`POST /api/session` is the dev launch and is unauthenticated; the `/wallet/*` and `/bet/*` routes (`routes/rgs.ts`)
identify the player by the `sessionID` in the body, like Stake's. `/api/debug/*` is open (except add-funds, which needs
the session as a bearer token) and only registered when `NODE_ENV` isn't `production`; the client gates its UI on
`VITE_DEBUG`. Everything is HTTP. The client depends only on the helpers in `src/api`.

## 9. Round lifecycle

A round belongs to one bet. There is no global loop and no betting window:

```text
bet placed → server picks a book → client replays its events (announce, dice roll, results) → endround settles
```

The outcome exists the moment the book is picked; the replay is presentation only. The client runs the replay on its own
clock — a 2 s announcement of the throwing order, then the keyframes — and calls `/wallet/end-round` when it ends,
which pays the round once. Each player has at most one unfinished round; a reload returns it from
`/wallet/authenticate` and the replay restarts from the book (§30).

## 10. Mathematical authority

All gambling maths runs on the server: probability tables, RNG, outcome selection, bet validation, payout, RTP,
balance. The client contains no alternative implementation. It may hold _display_ configuration (names, art,
animation) — presentation concerns only.

## 11. Outcome generation

Outcomes are generated **offline**. A deterministic fixed-step physics simulation (`server/src/sim/`, versioned
`PHYSICS_V1` and `PHYSICS_V2`, no `Math.random`, no trig - bit-identical anywhere) throws four dice with collisions and
records where every die lands and which face is up. Those rounds become the SDK's books (§42). At bet time the server only
**selects** a book by weight; the client never calls its own RNG and never re-simulates: it replays the book's
keyframes.

## 12. Outcome vs presentation

The book determines _what happened_ (the winners, each die's face and distance); the client determines _how it is
shown_ (the camera, the lighting, the replay). The
presentation sequence cannot change the outcome. A scene reads the round from `roundStore` and draws it.

## 13. Betting

The client owns the betting _interface_; the server owns bet _validation_ (session, balance, stake, limits, round
state, currency). Client-side validation exists for responsiveness; the server's is authoritative. The stake is held
in integer cents on the client and becomes a decimal string only in `toWireStart` (and micro-units only inside
`src/api`). A bet is allowed whenever the player has no unfinished round; the bet controls lock from the moment a bet
is placed until its round has been replayed and settled. One colour per bet.

## 14. Balance

The server owns the balance. The client displays what the server last reported — there is deliberately no "adjust
by delta" action in `balanceStore` — and may animate the displayed figure. `/wallet/play` returns the balance after the
stake is debited, and `/wallet/end-round` the balance after the payout; the display shows each as the server reports it
(a win appears when the replay ends, so the HUD never spoils the result).

## 15. Payout

Payout is calculated only on the server: the picked book's `payoutMultiplier` (integer, 100 = 1.0x) times the stake,
in integer cents. The multiplier is baked into the book when it is generated: 3.80x if the bet colour wins alone, a
split share on a tie, 1.0x if every die is eliminated, otherwise 0. The odds live in the SDK output (books and
lookup-table weights) and nowhere in server code. A round carries its `payout`; the HUD shows what the bet pays only
after the dice settle.

## 16. Mock game server

Real HTTP service, no framework (`server/src/http.ts` is a small method+path router over `node:http`). It supports
mock sessions and wallets, real betting and payout logic, weighted book selection from the SDK files, a **forced
winning colour and/or bonus** (picks a book where it wins, or where its paying die earned a 20, the bullseye or the jackpot), **simulated latency and errors**, and a reset for balance and session.
Development controls live under
`/api/debug/*`, exist only outside production, and are reachable from the client's debug dock.

## 17. Deterministic development

Outcomes are reproducible two ways: books are deterministic from a fixed master seed, so regenerating them yields
identical files, and `POST /api/debug/force-outcome { winner?, bonus? }` makes the next pick come from books where that
colour wins alone and/or the paying die earned that bonus (`twenty`, `bullseye` or `max`; on its own the bonus is the
bettor's, so their colour must win it) - a genuine physics result, pinned for a presentation test. A bonus is about one
book in a thousand, so forced picks scan every book in random order rather than redrawing by weight (a forced pick
that nothing fits is refused before the stake is taken). Only the single-player books honour a bonus; the multiplayer
round loop re-rolls physics and honours `winner` alone. The debug dock sets both from two drop-downs. The client contains no hidden
development RNG.

## 18. Client state

The client has a coarse phase machine, and a per-bet round that it plays but does not decide:

```text
phase: loading → (tutorial →) game      useGameBootstrap advances to `game` once assets are loaded AND Pixi has rendered
the round:   none → announcing → playing → results   started by a successful bet; driven by a local clock (`stageOf`)
```

`roundStore` holds the round the server dealt (its bet and the book's dice) and when its replay started on the local
clock, plus whether it has been settled. The dice are sampled from the keyframes at the local replay time
(`utils/playback.ts`); nothing the client does can change the result.

## 30. Failure and recovery

Network failure must never create an ambiguous gambling state. On every boot `initSession()` ends in
`POST /wallet/authenticate`, and `recoverFromServer` makes the stores match it: the balance and any unfinished round.
If the server holds one (a win that was never ended), the client replays it from the start and then ends it - nothing
needs persisting on the client. If `end-round` fails the round stays locked rather than guessing; a reload resumes
it. A lost round is already closed at play, so there is nothing to resume. The client never assumes "the request
probably worked".

## 31. Idempotency

Operations are protected against duplicates: one unfinished round per player (a second `/wallet/play` is refused until
`end-round`), an `end-round` that finds no active round pays nothing (so a round cannot pay twice), and one
`/wallet/play` request in flight at a time on the client.

## 32. Security

The server assumes the client is untrusted and never reads a client-provided balance, payout, outcome, RNG result,
win amount or completion state. The client may request an operation; the server decides whether it is valid.

## 33. Testing

- **Server** (`pnpm test:server`, `node --test`): the physics (determinism, termination, no tunnelling), scoring,
  book generation, weighted book selection, bets and settlement, session, RNG, the debug controls, CORS. The game's
  statistics (RTP, hit rate) come from the SDK run (§42). `server/src/test-client.ts` boots a real server per file.
- **Client** (Vitest + Testing Library, happy-dom): stores, controllers, recovery, bottom bar, modals, the API layer
  with a mocked `fetch`. WebGL needs a real GPU, so `createDiceScene` is tested against a mocked renderer (the scene graph is real) and
  everything that decides what to draw lives in pure, tested helpers.
- **End to end** (Playwright): the real client against the real mock server — betting, the replay, results, a winning
  and a losing bet, resuming after a reload.

## 34. Production server

The mock implements the same contract as the production RGS, so only the configuration should change: Stake passes
`sessionID` and `rgs_url` in the launch URL, and in dev `VITE_API_BASE_URL` points at the mock. The client must not
care which one it talks to.

## 35. Session and operator launch

In production Stake creates the session and launches the game with `?sessionID=…&rgs_url=…`. The dev mock stands in
for that launch: `POST /api/session` makes an HMAC-SHA256-signed HTTP round-trip to `POST /operator/launch`
(`X-Operator-ID`, `X-Timestamp`, `X-HMAC-SHA256`), then mints a session whose token is the `sessionID`. The secret never
reaches the browser. The ID is persisted to `localStorage` under `${GAME_ID}.sessionID`; `initSession()` is
adopt-from-URL → restore-and-authenticate → mint (dev only), and an `ERR_VAL` from authenticate or balance (the RGS has no separate session code) clears it and sends the client back to
`loading`. (The HMAC ceremony and `POST /api/session/refresh` are template leftovers the real RGS doesn't use; they
stay because the mock still launches through them.)

## 36. Provably-fair RNG

**Open.** The Math SDK docs describe pre-generated books and a weighted pick by the RGS, but say nothing about who
holds the RNG seed or how a player verifies a pick. The RGS picks the book in production, so our server holds no
seed, commit/reveal or verify endpoint any more (the per-player `/api/seed/*` and `/api/game/verify` are gone). The
mock picks with `crypto.randomInt`, which is not a fairness claim. `server/src/rng.ts` survives only as the byte stream
the physics throws are drawn from, so regenerating the books from the master seed gives identical files.

## 37. No odds on the client

The client holds **no** copy of the odds or the prices. Anything the player must see about what a round pays arrives
from the server - a round carries its own `payout` - and the odds exist only in the SDK output. If a game mirrors a
roster (symbols, names, art) by hand, a server test should fail when the two drift apart.

The one exception is the game info screen (`components/game-info`): Stake requires the rules, RTP, payouts and max win as front-end text, and the RGS has no endpoint for them, so `constants/rules.ts` mirrors the published odds by hand. It is display-only (nothing is ever priced from it), and `server/src/rules.test.ts` fails if it drifts from `odds.json` or the lookup tables, including each colour's measured RTP.

Its pictures come in three kinds. The screenshots (`src/assets/game-info/*.webp`: the three round steps, the numbered controls on a wide and a narrow screen, the replay panel) are captured from the real game, so regenerate them when the bottom bar, scoreboard or replay panel changes: `CAPTURE=1 pnpm exec playwright test capture-game-info --project=desktop-chrome`. The diagrams (scoring, elimination, the paytable icons, the bet mode dice) are vector, in `components/game-info/diagrams.tsx`. Drawn art goes in `src/assets/game-info/art/` and replaces its vector stand-in with no code change: `banner.webp`, `max-win.webp`, and `die-red.webp`, `die-green.webp`, `die-blue.webp`, `die-purple.webp`.

## 38. Rendering split

`App.tsx` mounts exactly **one** Pixi `<Application>` (`@pixi/react`) as the shell for loading and boot assets, and the
3D arena is a **second, sibling canvas** drawn by Three.js (`components/dice-scene`) — Pixi does not draw the dice.
**Every HTML overlay** (bottom bar, round HUD, loading screen, debug dock) is a **sibling of the canvases, not a child of
either**.

The arena is built in the simulation's frame (cm, z up) inside one group rotated into Three's y-up world, so the
server's positions and orientations are applied verbatim. `utils/playback.ts` samples the server's keyframes at the
server-corrected clock — pure, so it is tested without WebGL — and `createDiceScene` only draws what it is handed.
The die's face numbering mirrors `server/src/sim/d20.ts` literally; a test on each side pins the same table and the
client test checks the face drawn up equals the face the server read, from real simulated orientations.

## 39. State and headless controllers

Zustand stores live in `src/stores/` and hold **no cross-store subscriptions**. All cross-store effects live in
`components/system/StoreSync.tsx`. Round and debug actions that call the API live in headless controllers in the same
directory (`roundController`, `roundRecovery`, `debugController`); components act through them and through the
stores, never through `fetch`.

## 40. Rules

1. Never implement gambling logic in the client.
2. Never generate the authoritative outcome in the client.
3. Never calculate the authoritative balance in the client.
4. Never allow an animation to determine an outcome.
5. Never make UI components responsible for network communication.
6. Only `src/api/index.ts` knows the wire envelope; stores and components never touch a `message`, call `fetch`, or
   convert UI↔wire vocabularies. **6b:** money crosses the wire as a decimal string, never a float. **6c:** never
   duplicate the odds or prices on the client.
7. The mock server must behave like a real server.
8. Don't bypass the API in development because a direct function call is easier.
9. Before modifying an existing system, inspect its dependencies.
10. Don't introduce dependencies without justification.
11. Keep domain logic testable without rendering.
12. Finish the current milestone before starting unrelated work.

## 41. North star

You should be able to change the server maths without touching animation, art or UI; change the animation without
touching RNG, bets or payout; swap the mock server for the production one without rewriting the client — and ship a
new game by replacing the round and scenes, not the plumbing.

## 42. Math SDK and books

The Stake Math SDK (Python >= 3.12; Rust only for its optimiser) is **build-time tooling**. Pipeline:

```text
generate-rounds.ts (PHYSICS_V2, fixed master seed) → rounds.jsonl → math/games/dice_magic (run_spin() reads round i)
   → books_<colour>.jsonl.zst + lookUpTable_<colour>.csv + index.json → server/data/ → loaded by the mock RGS at boot
```

Four bet modes, one per colour, `cost: 1.0`. A book is `{ id, events, payoutMultiplier }` (integer, 100 = 1.0x) and
`events` are the round's keyframes and per-die results. The lookup table is `simId, weight, payoutMultiplier` (the
payout must equal the book's). A winning die pays by what it earned: a plain win, a win on a 20, a win within
`BULLSEYE_RADIUS_CM` of the centre (the bullseye), or a 20 inside the bullseye, which is the max win (the tier is
`tier_of` in `gamestate.py`; tied winners split their die's payout; every die eliminated refunds). The book's `diceRound`
event carries a `bonus` for the paying die so the screen can announce it. RTP is set through the weights, per colour:
`run.py` solves two factors in closed form, one on the plain paying rounds and one on the max-win rounds, so that every
colour has exactly the target RTP (Stake requires 96.0% to 96.7%; the game aims at 96.3%) **and** wins exactly one round
in four. One factor on every paying round would hit the RTP but skew a colour's win chance, because the few max-win
rounds fall unevenly between colours in a fixed sample. `server/src/books.ts` picks by weight; the odds live in
`math/games/dice_magic/game_config.py`, and the multiplayer server pays from the table `run.py` publishes as `odds.json`.
The plain win is solved so the sample's natural RTP is already close to the target (so the factors stay near 1); change
any multiplier, regenerate, and `server/src/rules.test.ts` fails until `src/constants/rules.ts` says the same.
Run `pnpm math:setup` once (Python venv in `math/env`), then `pnpm math:rounds` and `pnpm math:books` to regenerate `server/data/`. The server never edits a published book or table; a physics
change is a new `PHYSICS_Vn` and a regenerated set. Dice collisions are part of the simulation that makes the books,
so every replayed round shows real collisions.

### Physics versions and throw types

- **V1** (published, pinned by a hash test in `sim.test.ts`, never edit): random throws; it still deals the multiplayer
  mode. **V2** deals the single-player books: a bigger die (radius 2 cm, a real D20) and **aimed throws** whose type the
  seed picks per throw: a high soft **lob** or a gentle **roll** to the middle (25% each), or a low fast **strike** at a
  die already on the board (50%; the target is chosen at launch, so the first die thrown, with nothing to hit, rolls to
  the middle). The arena stays 20 cm and the score `face - distance`. About 15% of rounds have a **knock-out**: a die hit
  hard by another (contact impulse over 2) that is out of the arena within 0.25 s.
- The round the generator writes (and the book's `diceRound` event) carries `throws` (each die's resolved kind and a
  strike's target, in throwing order) and `knockouts` (`by`, `victim`, `at` seconds). They exist so the client can
  comment on the round (`src/utils/commentary.ts`); they never affect a payout. A V1 round has neither.
- About 1 in 500 V2 rounds ends with a die stacked on another that is slow to settle, so `generate-rounds.ts` rolls any
  round that plays over 8 s again with a derived nonce (deterministic). The client draws the die at the radius of the
  round's physics version (`DIE_RADIUS_CM` in `playback.ts`).

## 43. Bet replay

Stake requires every game to support bet replay (approval guideline "Game replay"; see its page under `stake-engine.com/docs/approval-guidelines/`). Stake opens a finished round with `?replay=true&game=&version=&mode=&event=&rgs_url=` and optional `amount`, `currency`, `lang`; `event` is the book's simulation id. `readReplayParams` (`utils/replay.ts`) reads it once at load into `REPLAY`; a missing or invalid `amount` or `currency` falls back to `1.00` / `USD`, and a replay missing a required param still shows an error rather than falling through to play.

In replay mode there is no session: `useGameBootstrap` skips `initSession` and the tutorial, `StoreSync` is not mounted (nothing settles, syncs or listens), and `<ReplayScreen>` replaces the bottom bar, so no control can start normal play. `getReplay` calls `GET /bet/replay/{game}/{version}/{mode}/{event}` (no `sessionID`; returns `{ payoutMultiplier, costMultiplier, state }`, a plain 404 for an unknown event) and builds the same `Round` a live bet deals, with `payout = amount x payoutMultiplier` and `active: false`, so the scene, `<RoundHud>` and playback are unchanged. The mock serves the route from `books.ts` `getBook`; to try one locally open `/?replay=true&game=dice-magic&version=1&mode=red&event=0&amount=1000000`.

The same screen opens in game from the menu (the bottom bar's menu button, "Replay last round"): `<ReplayOverlay>` builds the replay coordinates from the round just played (`Round.simId` is the book's id, kept from the `diceRound` event; `game` and `version` come from the `/{GameID}/{GameVersion}/` path Stake hosts the game under, else `GAME_ID` and `1`) and renders `<ReplayScreen onClose>`, so it fetches through `/bet/replay` exactly as a launched replay does. The live round is put aside in `roundStore` and the arena emptied while it plays, and put back untouched on close. The menu only offers it once a round has finished and has a `simId`, so it never replaces a round in play (a shared round has none).

Not done: `lang` (the game has no localisation), the social-mode wording rules (the jurisdiction page needs a Stake login), and the cost shown for a mode whose `costMultiplier` is not 1 has only been exercised in unit tests.
