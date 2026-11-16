# Architecture

Dice Magic is a **server-authoritative gambling game** with a thin presentation client. Each bet is dealt one
pre-simulated four-dice round - a "book" generated offline by our physics and published through the **Stake Math SDK**
(§42) - and the client replays it (see §9). The central principle:

> **The client presents. The server decides.**

> **Migration status:** this document describes the target design (Math SDK books, per-bet rounds; BUILD-PLAN
> Revision 2). The code still implements the earlier shared-round/websocket design until BUILD-PLAN phases B-D land;
> §5, §9, §18, §30 and §39 will match the code once they do.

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

In development the game server is the **mock server** in `server/`: the real API contract, real round lifecycle, real
bet validation, real payout arithmetic, a development RNG and test controls. It reproduces the _interface and
behaviour_ of the production server; it does not move gambling logic into the client.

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
server/src/       index, http (router), ws, roundLoop, rounds (scoring), sim/ (deterministic physics), config, sessions,
                  operator-auth, rng, seeds, constants, money, debug-state, routes/{session,operator,game,seed,debug,docs}
server/scripts/   generate-rounds (physics → rounds for the Math SDK)
```

Imports use the `@api`, `@components`, `@stores`… bucket aliases (`tsconfig.json` and `vite.config.js` must agree);
`./` for siblings; `../` is an ESLint error inside `src/`.

## 5. Wire contract

Rounds are **per bet**. Placing a bet is **one endpoint**: `POST /api/game/play` with
`{ "message": { "start": { "stake": "1.00", "colour": "red" } } }`. The colour is the SDK bet mode. The server debits
the stake, picks a book for that mode by weight and returns its `events` (the keyframes, per-die faces and scores).
The round is settled on `endround` (or auto-close), crediting `stake × payoutMultiplier`. There is no websocket and
no shared clock. The exact RGS request/response shapes are an open item (BUILD-PLAN Revision 2); this section is
updated when they are fixed.

Read-only endpoints never name the game (the session is scoped to one player + game + currency):

```text
POST /api/game/current        balance + the caller's unfinished round, if any (a reload resumes its replay, §30)
GET  /api/game/history        the caller's settled bets, newest first
GET  /api/game/balance        authoritative live balance
POST /api/game/verify         mock only: replay a book's round from its seed (§36)
```

Rules: `camelCase` fields; **money is always a decimal string** (`"1.00"`), never a float; zero-valued fields are
emitted, not omitted; failures are a non-2xx with `{ error: { code, message } }`. The client's types are in
`src/types/api.ts`; `server/openapi.yaml` (Swagger UI at `GET /docs`) is the human-readable contract. Both are kept in
step by hand — a change to a route or a wire shape updates both in the same commit.

## 6. Player session

A session is established before play and holds the authoritative player state: `sessionToken`, `playerId`,
`currency`, `balance`. The client caches the token; the server remains authoritative.

## 7. Client API layer

`src/api/index.ts` is the **only** file in `src/` that knows the `{ message: { … } }` envelope, the URLs or `fetch`.
It owns session bootstrap, the bearer token, the 401 handling, and the adapters that hide wire quirks. Everything else
calls plain typed functions — `api.placeBet({ stake, colour })`, `api.getBalance()`, `api.getCurrent()` — and never
builds or reads a `message`. One `/play` request is allowed in flight at a time.

## 8. Server API

`POST /api/session` is unauthenticated. `/api/game/*` and `/api/seed/*` need the bearer token (`requireSession`).
`/api/debug/*` is open and only registered when `NODE_ENV` isn't `production`; the client gates its UI on
`VITE_DEBUG`. Everything is HTTP. The client depends only on the helpers in `src/api`.

## 9. Round lifecycle

A round belongs to one bet. There is no global loop and no betting window:

```text
bet placed → server picks a book → client replays its events (announce, dice roll, results) → endround settles
```

The outcome exists the moment the book is picked; the replay is presentation only. Settlement runs once, server-side,
and only moves an `open` bet. Each player has at most one unfinished round; a reload returns it from
`/api/game/current` and the replay restarts from the book (§30).

## 10. Mathematical authority

All gambling maths runs on the server: probability tables, RNG, outcome selection, bet validation, payout, RTP,
balance. The client contains no alternative implementation. It may hold _display_ configuration (names, art,
animation) — presentation concerns only.

## 11. Outcome generation

Outcomes are generated **offline**. A deterministic fixed-step physics simulation (`server/src/sim/`, versioned
`PHYSICS_V1`, no `Math.random`, no trig - bit-identical anywhere) throws four dice with collisions and records where
every die lands and which face is up. Those rounds become the SDK's books (§42). At bet time the server only
**selects** a book by weight; the client never calls its own RNG and never re-simulates: it replays the book's
keyframes.

## 12. Outcome vs presentation

The book determines _what happened_ (the winners, each die's face and distance); the client determines _how it is
shown_ (the camera, the lighting, the replay). The
presentation sequence cannot change the outcome. A scene reads the round from `roundStore` and draws it.

## 13. Betting

The client owns the betting _interface_; the server owns bet _validation_ (session, balance, stake, limits, round
state, currency). Client-side validation exists for responsiveness; the server's is authoritative. The stake is held
in integer cents on the client and becomes a decimal string only in `toWireStart`. Betting is only open during the
round's betting phase; one colour per player per round.

## 14. Balance

The server owns the balance. The client displays what the server last reported — there is deliberately no "adjust
by delta" action in `balanceStore` — and may animate the displayed figure. **`metadata.balance` on a `/game/play`
response is not the balance** (it is `"0"`): after a round the client reads `GET /api/game/balance`.

## 15. Payout

Payout is calculated only on the server: the picked book's `payoutMultiplier` (integer, 100 = 1.0x) times the stake,
in integer cents. The multiplier is baked into the book when it is generated: 3.80x if the bet colour wins alone, a
split share on a tie, 1.0x if every die is eliminated, otherwise 0. The odds live in the SDK output (books and
lookup-table weights) and nowhere in server code. A settled bet carries its `payout`; an open one carries
`potentialPayout` for its book.

## 16. Mock game server

Real HTTP service, no framework (`server/src/http.ts` is a small method+path router over `node:http`). It supports
mock sessions and wallets, real betting and payout logic, weighted book selection from the SDK files, a **forced
winning colour** (picks a book where it wins), round history, **simulated latency and errors**, and a reset for balance and session. Development controls live under
`/api/debug/*`, exist only outside production, and are reachable from the client's debug dock.

## 17. Deterministic development

Outcomes are reproducible two ways: books are deterministic from a fixed master seed, so regenerating them yields
identical files, and `POST /api/debug/force-outcome { winner }` makes the next pick come from books where that colour
wins alone - a genuine physics result, pinned for a presentation test. The client contains no hidden
development RNG.

## 18. Client state

The client has a coarse phase machine, and a per-bet round that it plays but does not decide:

```text
phase: loading → (tutorial →) game      useGameBootstrap advances to `game` once assets are loaded AND Pixi has rendered
the round:   idle → playing → results   started by a successful bet; the replay is driven by a local clock
```

`roundStore` holds the active round (the book's events) and the player's `Bet`. The dice are sampled from the
keyframes at the local replay time; nothing the client does can change the result.

## 30. Failure and recovery

Network failure must never create an ambiguous gambling state. On every boot `initSession()` ends in
`POST /api/game/current`, and `recoverFromServer` makes the stores match it: the balance, the current round and the
player's bet on it. If the server holds an unfinished round, `/current` returns its book and the client restarts the replay
(or shows the result if it was already over) - nothing needs persisting on the client. A disconnect never affects
settlement. The client never assumes "the request probably worked".

## 31. Idempotency

Operations are protected against duplicates: one unfinished round per player (a second `/play` is refused until
`endround`), settlement that only ever moves an `open` bet so a round cannot pay twice, and one `/play` request in
flight at a time on the client.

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

The mock implements the same contract as the production server, so only the environment configuration
(`VITE_API_BASE_URL`) should change. The client must not care which one it talks to.

## 35. Session and operator launch

Session creation mirrors a real RGS operator handshake: `POST /api/session` makes an HMAC-SHA256-signed HTTP
round-trip to `POST /operator/launch` (`X-Operator-ID`, `X-Timestamp`, `X-HMAC-SHA256`), then mints a bearer token.
The secret never reaches the browser. A launch URL may carry `?sessionToken=…`; the API layer adopts it and strips it
from the address bar. `POST /api/session/refresh` rotates the token (each token refreshes once). The token is
persisted to `localStorage` under `${GAME_ID}.sessionToken`; `initSession()` is adopt-from-URL → restore-and-verify →
create, and any 401 clears the token and sends the client back to `loading`.

## 36. Provably-fair RNG

**Open.** The Math SDK docs describe pre-generated books and a weighted pick by the RGS, but say nothing about who
holds the RNG seed or how a player verifies a pick. Until Stake confirms, the mock keeps the HMAC byte stream in
`server/src/rng.ts` only to choose the sim id, and `POST /api/game/verify` replays a book's round from its seed
(`PHYSICS_V1` is deterministic, so a book can be regenerated and compared). Neither is a production fairness claim.
The per-player `/api/seed/*` endpoints and per-round commit/reveal are removed with the shared round.

## 37. No odds on the client

The client holds **no** copy of the odds or the prices. Anything the player must see about what a round pays arrives
from the server - a bet carries its own `potentialPayout`, and the odds exist only in the SDK output. If a game mirrors a roster (symbols, names, art) by hand, a server test should fail when the
two drift apart.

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
generate-rounds.ts (PHYSICS_V1, fixed master seed) → rounds.jsonl → math/games/dice_magic (run_spin() reads round i)
   → books_<colour>.jsonl.zst + lookUpTable_<colour>.csv + index.json → server/data/ → loaded by the mock RGS at boot
```

Four bet modes, one per colour, `cost: 1.0`. A book is `{ id, events, payoutMultiplier }` (integer, 100 = 1.0x) and
`events` are the round's keyframes and per-die results. The lookup table is `simId, weight, payoutMultiplier` (the
payout must equal the book's). RTP is set through the weights, per colour: `run.py` scales the paying rounds' weights in closed form to hit 95%
(this game has one win band, so the SDK's Rust optimiser isn't needed), which also absorbs any positional bias between
the fixed start positions. `server/src/books.ts` picks by weight; the odds live in `math/games/dice_magic/game_config.py`.
Run `pnpm math:rounds` then `pnpm math:books` (Python venv in `math/env`) to regenerate `server/data/`. The server never edits a published book or table; a physics
change is a new `PHYSICS_Vn` and a regenerated set. Dice collisions are part of the simulation that makes the books,
so every replayed round shows real collisions.
