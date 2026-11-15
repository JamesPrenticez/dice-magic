# Architecture

The template is a **server-authoritative gambling game** with a thin presentation client. The central principle:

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
 PLAYER → CLIENT (React UI, Pixi scenes, audio) → API → GAME SERVER (session, bet, round, RNG, payout, balance)
                                                          ↓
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
│   └── …         bottom-bar, loading-screen, result-modal, placeholder-scene, debug-dock, …
├── constants/    config (GAME_ID, GAME_TITLE, API_BASE_URL), asset manifest
├── game-ui/      the vendored UI kit and its design tokens (@game-ui)
├── hooks/        custom hooks
├── stores/       Zustand presentation state
├── styles/       global CSS and tokens
├── types/api.ts  the wire contract (§5)
└── utils/        pure helpers
server/src/       index, http (router), config, sessions, operator-auth, rng, seeds, rounds, constants, money,
                  debug-state, routes/{session,operator,game,seed,debug,docs}
```

Imports use the `@api`, `@components`, `@stores`… bucket aliases (`tsconfig.json` and `vite.config.js` must agree);
`./` for siblings; `../` is an ESLint error inside `src/`.

## 5. Wire contract

Every game action goes through **one endpoint**: `POST /api/game/play`. The body is `{ "message": { <oneVariant> } }`,
the response `{ "message": <RoundResult>, "roundId": "…" }`. `message` is a discriminated union — exactly one variant:

```text
start       the player's bet: open the round (the server debits the stake and rolls the outcome now)
complete    presentation finished: settle the round (the server credits the payout)
```

Read-only endpoints never name the game (the session is scoped to one player + game + currency):

```text
POST /api/game/current        balance + any in-progress round to resume (§30)
GET  /api/game/round/{id}     full detail for one round
GET  /api/game/history        completed rounds, newest first
GET  /api/game/balance        authoritative live balance
POST /api/game/verify         recompute a past outcome from its seeds (§36)
POST /api/seed/{current|rotate|reveal|upcoming}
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
calls plain typed functions — `api.startRound({ stake })`, `api.completeRound(id)`, `api.getBalance()`,
`api.getCurrent()` — and never builds or reads a `message`. One `/play` request is allowed in flight at a time.

## 8. Server API

`POST /api/session` is unauthenticated. `/api/game/*` and `/api/seed/*` need the bearer token (`requireSession`).
`/api/debug/*` is open and only registered when `NODE_ENV` isn't `production`; the client gates its UI on
`VITE_DEBUG`. Transport is HTTP, but the client depends only on the helpers in `src/api`.

## 9. Round lifecycle

The server owns it: create round → accept and validate the bet → lock it → generate the outcome → calculate the
payout → update the balance → return the result → (on `complete`) settle. At most one round is open per player.
The client receives the result and begins presentation.

## 10. Mathematical authority

All gambling maths runs on the server: probability tables, RNG, outcome selection, bet validation, payout, RTP,
balance. The client contains no alternative implementation. It may hold _display_ configuration (names, art,
animation) — presentation concerns only.

## 11. Outcome generation

The outcome is generated by the server **before** presentation begins, from one provably-fair stream (§36).
The client never calls its own RNG to determine a result.

## 12. Outcome vs presentation

The server determines _what happened_ (`multiplier: "2.00"`); the client determines _how it is shown_. The
presentation sequence cannot change the outcome. A scene reads the round from `roundStore` and draws it.

## 13. Betting

The client owns the betting _interface_; the server owns bet _validation_ (session, balance, stake, limits, round
state, currency). Client-side validation exists for responsiveness; the server's is authoritative. The stake is held
in integer cents on the client and becomes a decimal string only in `toWireStart`.

## 14. Balance

The server owns the balance. The client displays what the server last reported — there is deliberately no "adjust
by delta" action in `balanceStore` — and may animate the displayed figure. **`metadata.balance` on a `/game/play`
response is not the balance** (it is `"0"`): after a round the client reads `GET /api/game/balance`.

## 15. Payout

Payout is calculated only on the server: `stake × outcome.multiplier`, rounded to the cent with integer arithmetic.
The response carries `total`, `wagered` and `net` (negative when the round pays less than the stake).

## 16. Mock game server

Real HTTP service, no framework (`server/src/http.ts` is a small method+path router over `node:http`). It supports
mock sessions and wallets, real betting and payout logic, a development RNG, **forced outcomes**, seeded outcomes,
round history, **simulated latency and errors**, and a reset for balance and session. Development controls live under
`/api/debug/*`, exist only outside production, and are reachable from the client's debug dock.

## 17. Deterministic development

Outcomes are reproducible two ways: the provably-fair seeds (§36) replay any round exactly, and
`POST /api/debug/force-outcome` pins the next rounds for a presentation test. The client contains no hidden
development RNG.

## 18. Client state

The client has a presentation state machine, separate from the server's round state:

```text
phase: loading → (tutorial →) game          useGameBootstrap advances to `game` once assets are loaded AND Pixi has rendered
within game:  idle → playing → result → idle    openRound() → present → land() → closeRound() → result modal
```

The client may be presenting the result while the server already considers the round settled — it is simply showing
the resolved outcome.

## 30. Failure and recovery

Network failure must never create an ambiguous gambling state. On every boot (and after a reconnect)
`initSession()` ends in `POST /api/game/current`, and `recoverFromServer` makes the stores match it:

```text
{ active: false }                  → nothing to resume, go to betting
{ active: true, roundId, stake }   → fetch GET /round/{id} and resume presentation from it
```

The `current` response is client-safe: it withholds the outcome while the round is open. The in-flight round id is
also persisted, so a reload mid-payout still finds a round the server settled. The client never assumes "the request
probably worked".

## 31. Idempotency

Operations are protected against duplicates: one open round per player (`round_already_started`), one completion per
round (`round_already_completed`), and one `/play` request in flight at a time on the client. The server never takes a
stake without a round to back it.

## 32. Security

The server assumes the client is untrusted and never reads a client-provided balance, payout, outcome, RNG result,
win amount or completion state. The client may request an operation; the server decides whether it is valid.

## 33. Testing

- **Server** (`pnpm test:server`, `node --test`): session, bet validation, RNG, RTP, payout, balance, round lifecycle,
  duplicates, the debug controls, CORS. `server/src/test-client.ts` boots a real server per file.
- **Client** (Vitest + Testing Library, happy-dom): stores, controllers, recovery, bottom bar, modals, the API layer
  with a mocked `fetch`. Pixi scenes need a real canvas, so they are excluded from coverage — keep their logic in
  tested helpers.
- **End to end** (Playwright): the real client against the real mock server — session, a round, the balance.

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

A round derives deterministically from a **server seed** (committed as a hash before play, revealed after rotation),
a **client seed** and a **nonce** that increments per round. `server/src/rng.ts` is an HMAC-SHA256 byte stream with
unbiased `rollInt`, `rollWeighted` and `shuffle`. `POST /api/seed/rotate` reveals the old server seed (blocked while a
round is open); `POST /api/game/verify` recomputes a past round from its triple. Same inputs, same round — that is
the proof. Forced debug rounds intentionally don't verify.

## 37. No odds on the client

The client holds **no** copy of the odds or the prices. Anything the player must see about what a round pays arrives
with the round itself. If a game mirrors a roster (symbols, names, art) by hand, a server test should fail when the
two drift apart.

## 38. Rendering split

`App.tsx` mounts exactly **one** `<Application>` (`@pixi/react`) holding the scene graph. **Every HTML overlay** (bottom
bar, modals, loading screen, debug dock) is a **sibling of the canvas, not a child of it**.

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
new game by replacing the placeholder round and scenes, not the plumbing.
