# Architecture

Dice Magic is a **server-authoritative, shared-round gambling game** with a thin presentation client. Four dice are
thrown in one server-simulated round that every player bets on and watches (see §9). The central principle:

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
 PLAYER → CLIENT (React UI, Three.js arena, audio) ⇄ API + websocket → GAME SERVER (sessions, ONE round loop,
                                                          ↓               physics sim, bets, settlement, balance)
                                              RNG / CASINO PLATFORM (production)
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
server/scripts/   simulate-batch (the 100k-round statistics run)
```

Imports use the `@api`, `@components`, `@stores`… bucket aliases (`tsconfig.json` and `vite.config.js` must agree);
`./` for siblings; `../` is an ESLint error inside `src/`.

## 5. Wire contract

Rounds are **shared**: one global round that every player bets on, pushed over a websocket (`GET /ws?token=…`). A
message is `{ type: "state" | "settled", round: RoundSnapshot, bet: Bet | null }`: `state` on connect and at every phase
change, `settled` when results are in (without the playback keyframes the client already holds). The only HTTP
action is placing the player's bet, through **one endpoint**: `POST /api/game/play` with
`{ "message": { "start": { "stake": "1.00", "colour": "red" } } }`. Placing again before betting closes replaces the
bet; there is no `complete` — the server settles every round itself.

Read-only endpoints never name the game (the session is scoped to one player + game + currency):

```text
POST /api/game/current        balance + the current round + the caller's bet (the HTTP twin of a socket connect, §30)
GET  /api/game/round/{id}     the current or a recently settled round (seed revealed once settled)
GET  /api/game/history        the caller's settled bets, newest first
GET  /api/game/balance        authoritative live balance
POST /api/game/verify         replay a round from its revealed seeds (§36)
POST /api/seed/{current|rotate|reveal|upcoming}   vestigial — see §36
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
calls plain typed functions — `api.placeBet({ stake, colour })`, `api.getBalance()`, `api.getCurrent()`,
`api.connectRounds(handlers)` — and never builds or reads a `message`. One `/play` request is allowed in flight at a time.
`connectRounds` owns the websocket: it authenticates with the session token and reconnects with backoff.

## 8. Server API

`POST /api/session` is unauthenticated. `/api/game/*` and `/api/seed/*` need the bearer token (`requireSession`).
`/api/debug/*` is open and only registered when `NODE_ENV` isn't `production`; the client gates its UI on
`VITE_DEBUG`. Bets are HTTP; the round itself is pushed over the websocket (`src/ws.ts`, authenticated by `?token=`). The client
depends only on the helpers in `src/api`.

## 9. Round lifecycle

The server owns it, and there is exactly **one** live round at a time (`server/src/roundLoop.ts`), run on a timer chain:

```text
betting (10 s) → playing (announce, then the dice roll) → results → the next round's betting
```

A server seed is committed (hash published) when betting opens. When it closes, the physics simulation runs once
(~50 ms) and the whole result — throwing order, throws, keyframes, scores, winners — exists from that moment; the
spec's "locked / simulating" states are instantaneous. Settlement runs once, server-side, whether or not anyone is
connected, then the seed is revealed. Each player has at most one bet per round (colour changes replace it).

## 10. Mathematical authority

All gambling maths runs on the server: probability tables, RNG, outcome selection, bet validation, payout, RTP,
balance. The client contains no alternative implementation. It may hold _display_ configuration (names, art,
animation) — presentation concerns only.

## 11. Outcome generation

The outcome is generated by the server **before** presentation begins, from one provably-fair stream (§36): the
throwing order and each die's throw come from it, then a deterministic fixed-step physics simulation
(`server/src/sim/`, no `Math.random`, no trig — bit-identical anywhere) decides where every die lands and which face
is up. The client never calls its own RNG, and never re-simulates: it only replays the server's keyframes.

## 12. Outcome vs presentation

The server determines _what happened_ (the winners, each die's face and distance); the client determines _how it is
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

Payout is calculated only on the server: a winning colour pays `stake × WIN_MULTIPLIER` (`server/src/constants.ts`),
shared equally between tied winners, rounded to the cent with integer arithmetic. Losers pay nothing, and if every
die is eliminated nobody won, so every stake is refunded. A settled bet carries its `payout`; an open one carries
`potentialPayout`, the server's quote of what it pays if its colour wins alone.

## 16. Mock game server

Real HTTP service, no framework (`server/src/http.ts` is a small method+path router over `node:http`). It supports
mock sessions and wallets, real betting and payout logic, a development RNG, a **forced winning colour**, seeded
outcomes, round history, **simulated latency and errors**, and a reset for balance and session. Development controls live under
`/api/debug/*`, exist only outside production, and are reachable from the client's debug dock.

## 17. Deterministic development

Outcomes are reproducible two ways: the provably-fair seeds (§36) replay any round exactly, and
`POST /api/debug/force-outcome { winner }` re-rolls every round (with fresh seeds, so it will not verify) until that
colour wins alone — a genuine physics result, pinned for a presentation test. The client contains no hidden
development RNG.

## 18. Client state

The client has a coarse phase machine, and mirrors the server's round — it does not run one of its own:

```text
phase: loading → (tutorial →) game      useGameBootstrap advances to `game` once assets are loaded AND Pixi has rendered
the round:   betting → playing → results   pushed by the server over the websocket into roundStore (`round.phase`)
```

`roundStore` holds the latest `RoundSnapshot`, the player's `Bet`, the offset between the server's clock and the
local one, and whether the socket is open. Everything that moves — the countdown, the throw order, the dice — is
driven by the server's timestamps corrected by that offset, so every client shows the same moment.

## 30. Failure and recovery

Network failure must never create an ambiguous gambling state. On every boot `initSession()` ends in
`POST /api/game/current`, and `recoverFromServer` makes the stores match it: the balance, the current round and the
player's bet on it. After that the websocket takes over, and **every (re)connect begins with the server resending the
current snapshot** (including the keyframes and `playbackStartsAt` mid-round), so a dropped connection or a reload
resumes exactly where the round is — a late joiner picks up the dice mid-air. Nothing needs persisting on the client.
A disconnect never affects the simulation or settlement. The client never assumes "the request probably worked".

## 31. Idempotency

Operations are protected against duplicates: one bet per player per round (a repeat replaces it, and an identical
repeat changes nothing), settlement that only ever moves an `open` bet so a round cannot pay twice, and one `/play`
request in flight at a time on the client. A stake is only taken against a round that is accepting bets.

## 32. Security

The server assumes the client is untrusted and never reads a client-provided balance, payout, outcome, RNG result,
win amount or completion state. The client may request an operation; the server decides whether it is valid.

## 33. Testing

- **Server** (`pnpm test:server`, `node --test`): the physics (determinism, termination, no tunnelling), scoring,
  the round loop on mock timers, bets and settlement, the websocket, session, RNG, the debug controls, CORS. The whole
  game's statistics are `pnpm simulate` (100k rounds). `server/src/test-client.ts` boots a real server per file.
- **Client** (Vitest + Testing Library, happy-dom): stores, controllers, recovery, bottom bar, modals, the API layer
  with a mocked `fetch`. WebGL needs a real GPU, so `createDiceScene` is tested against a mocked renderer (the scene graph is real) and
  everything that decides what to draw lives in pure, tested helpers.
- **End to end** (Playwright): the real client against the real mock server — betting, locking, results, a winning
  and a losing bet, replacing a bet, resuming after a reload. Rounds are global, so these specs run serially.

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

Each shared round derives deterministically from a fresh **server seed** (its hash published when betting opens,
revealed with the results), a fixed public **client seed** (`dice-magic`) and the **round number** as the nonce.
`server/src/rng.ts` is an HMAC-SHA256 byte stream with unbiased `rollInt`, `rollWeighted` and `shuffle`; the
throwing order and every throw parameter are drawn from it, then the versioned physics config (`PHYSICS_V1`) turns
them into a result. `POST /api/game/verify` replays a round from its revealed triple and returns the same
`diceOutcome`. Same inputs, same round — that is the proof. Forced debug rounds intentionally don't verify.

The per-player `/api/seed/*` endpoints are vestigial: a player's own seed pair no longer decides any outcome. They stay
until the Stake Engine provably-fair protocol is known, when the seed handling moves behind one module.

## 37. No odds on the client

The client holds **no** copy of the odds or the prices. Anything the player must see about what a round pays arrives
from the server — a bet carries its own `potentialPayout`. If a game mirrors a roster (symbols, names, art) by hand, a server test should fail when the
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
`components/system/StoreSync.tsx`, which also owns the round websocket. Round and debug actions that call the API live in headless controllers in the same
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
