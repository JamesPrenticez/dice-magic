<div align="center">

<img src="src/assets/images/title.webp" alt="Dice Magic" width="520" />

### Four dice. One arena. No walls.

A server-authoritative casino game built for **Stake Engine**: deterministic physics, a vendored maths SDK,
and a React + Three.js client that only ever _presents_ what the server decided.

[**Play it live**](https://dice-magic-web.onrender.com/) &nbsp;·&nbsp; [Architecture](docs/ARCHITECTURE.md) &nbsp;·&nbsp; [Game design](docs/DICE-MAGIC-SPEC.md)

![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=black)
![Three.js](https://img.shields.io/badge/Three.js-WebGL-000000?logo=threedotjs&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-build-646cff?logo=vite&logoColor=white)
![Node](https://img.shields.io/badge/Node-24-339933?logo=nodedotjs&logoColor=white)
![Playwright](https://img.shields.io/badge/e2e-Playwright-2ead33?logo=playwright&logoColor=white)

<br />

<img src="docs/images/gameplay.webp" alt="A finished round: red wins with an 18 rolled 10.19 cm from the centre" width="860" />

</div>

## The game

Four coloured D20s are thrown into a 40 cm arena **with no walls**. You bet on the colour you think will win.

> **score = the face that lands up − the die's distance from the centre (cm)**

The highest surviving score wins, so a big roll far from the middle can still beat a small one dead centre, and a
hard throw can knock another die clean off the edge. Land a 20, or finish in the bullseye, and the payout climbs.

<div align="center">
<img src="docs/images/tutorial.webp" alt="The in-game tutorial scoring three dice on the real board" width="720" />
<br /><sub>The tutorial plays on the real board with the real dice, not a mock-up.</sub>
</div>

## Engineering highlights

**The client presents, the server decides.** Every outcome, balance and payout comes from the server. The client
never rolls a die, never computes a payout and holds no odds; it replays what it was handed. That boundary
([ARCHITECTURE §2](docs/ARCHITECTURE.md)) is the rule the rest of the design follows.

- **A physics engine written from scratch, and deterministic to the bit.**
  [`server/src/sim/`](server/src/sim/) is a fixed-step rigid-body world for four D20s: quaternion rotation,
  vertex-vs-floor contacts, SAT convex-hull dice-on-dice collisions, sequential impulses with Coulomb friction.
  Everything iterates in a fixed order with no `Math.random` and no unordered collections, so the same input gives the
  same bits out. Physics is versioned (`PHYSICS_V1`, `PHYSICS_V2`) and a published version is never edited, only
  superseded, so an old round can always be replayed exactly.
- **Provably-fair randomness.** Throws are drawn from an HMAC-SHA256 byte stream keyed by
  `(serverSeed, clientSeed, nonce)`; the server publishes the SHA-256 commitment first. Same triple, same round.
- **Built on the Stake Math SDK.** The simulation runs offline into rounds, the vendored SDK turns them into
  "books", and the lookup-table weights are tuned so the game's RTP lands at 96.3% (Stake requires 96.0-96.7%). The
  odds live in one place, and the server just picks a book by weight.
- **The same API Stake's production RGS speaks.** A mock RGS implements the `/wallet/*` contract (integer money with
  six decimals, `ERR_*` codes, resumable rounds), documented in an OpenAPI spec with Swagger UI, so the client runs
  unchanged against the real thing. Only one file, `src/api`, knows the wire shapes.
- **Two games from one codebase.** Single-player (a private round per bet) and multiplayer (a timed shared round
  pushed over a websocket) share sessions, wallet, physics and debug tooling, selected by a build flag.
- **A WebGL arena that is only a viewer.** A Three.js scene samples the server's recorded keyframes at the local
  clock, with orbit, pinch-zoom and a portrait/landscape-aware camera. The die's face table exists on both sides and a
  test on each pins the same numbers, so what faces up on screen is what settled the bet.
- **Bet replay and crash recovery.** Any finished round can be replayed from its simulation id (a Stake approval
  requirement), and reloading mid-round resumes the unpaid round instead of losing it.
- **Verified at every level.** Hundreds of Vitest unit and component tests (with a coverage gate in CI), the server's own
  `node --test` suite, and Playwright end-to-end specs across desktop and mobile on Chromium, Firefox and WebKit. CI
  runs lint, typecheck, tests and build, with the end-to-end suite as its own job; Husky, lint-staged and commitlint keep commits clean and conventional.
- **Loading is budgeted.** Boot assets are preloaded behind a progress bar, big audio streams instead of blocking,
  images are compressed, and the Render config marks hashed assets as immutable.

### How it fits together

```text
 OFFLINE   physics sim (server/src/sim)  ->  rounds  ->  Stake Math SDK  ->  books + lookup tables (RTP-tuned)
                                                                                    |
 PLAYER -> CLIENT (React UI, Three.js arena, audio)  <->  HTTP / websocket  <->  RGS: sessions, bets,
            presents only                                                         weighted book pick, payout
```

### Tech stack

| Area    | What                                                                              |
| ------- | --------------------------------------------------------------------------------- |
| Client  | React 19, TypeScript, Vite, Zustand, styled-components, Three.js, Pixi.js, Howler |
| Server  | Node 24 running TypeScript natively, a custom HTTP router, `ws`                   |
| Maths   | Stake Math SDK (Python), vendored and pinned                                      |
| Quality | Vitest, Testing Library, Playwright, ESLint, Prettier, Storybook, GitHub Actions  |
| Hosting | Render (static client and server) via a Blueprint                                 |

---

# Developer guide

## Quick start

```bash
pnpm install
cp .env.example .env     # optional — everything has a dev default
pnpm math:setup          # one-off: Python venv for the Math SDK (needs Python 3.12+)
pnpm math:rounds         # one-off, ~2 min: run the dice physics (see docs/ARCHITECTURE.md §42)
pnpm math:books          # one-off: build the books into server/data/
pnpm dev                 # client on :4200, mock server on :4201
```

Needs Node 24 (the server runs TypeScript natively), pnpm 10 and, to build the books, Python 3.12+.

## Game modes

One codebase, two games. The client picks its mode with `VITE_GAME_MODE` (the default, read when the client is built); the server hosts its game(s) with `SERVER_MODE`. Both accept `single` (the default) and `multi`, the server also `both`, and anything else stops the process with an error.

| Mode               | Players            | Client talks to                                                              | Server (`server/`)                                                          |
| ------------------ | ------------------ | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `single` (default) | one, own rounds    | Stake's RGS wallet API (`src/api/stake.ts`): every bet is dealt its own book | `routes/rgs.ts`, the mock of Stake's RGS; needs the books in `server/data/` |
| `multi`            | many, shared round | our multiplayer RGS (`src/api/multiplayer.ts`)                               | `src/multiplayer/`: a timed round everyone bets on, pushed over a websocket |

In `multi` the dice replay for everyone, so a player who didn't bet watches the round as a spectator, and the bet controls are open only during the betting window. The server for `multi` is its own module (`server/src/multiplayer/`); it shares the HTTP router, sessions, wallet, physics and debug controls with the Stake mock, and pays at the odds the SDK publishes in `server/data/odds.json` (written by `pnpm math:books`; the server won't start without it). It never loads the books themselves. Its previous standalone implementation is tagged `multiplayer-v0`.

### The mode switch (staging)

`VITE_MODE_TOGGLE=true` adds a **Single player / Multiplayer** switch (top-left) to the one client build. Choosing a mode saves it in `localStorage` and reloads the page into it, so nothing leaks from one mode to the other; `?mode=multi` in the URL opens straight into a mode (and wins over the saved choice). With `SERVER_MODE=both` one server hosts both games on one session and one wallet, so the balance is the same on either side of the switch.

**Without `VITE_MODE_TOGGLE` the build is fixed to `VITE_GAME_MODE`:** no switch is rendered and neither `?mode=` nor `localStorage` is read. That is the Stake build.

| Deployment       | Client build                          | Server                    | Scripts                                            |
| ---------------- | ------------------------------------- | ------------------------- | -------------------------------------------------- |
| Staging          | `VITE_MODE_TOGGLE=true`               | `SERVER_MODE=both`        | `pnpm dev:staging`, `build:staging`, `e2e:staging` |
| Stake            | `VITE_GAME_MODE=single`, toggle unset | none of ours: Stake's RGS | `pnpm build`                                       |
| Multiplayer only | `VITE_GAME_MODE=multi`, toggle unset  | `SERVER_MODE=multi`       | `pnpm dev:multi`, `build:multi`, `e2e:multi`       |

`.env.staging` and `.env.multi` hold those settings for the scripts above.

Which server a build reaches:

| Server          | When                                                                                                         |
| --------------- | ------------------------------------------------------------------------------------------------------------ |
| Stake RGS       | `single` in production. Stake launches the game with `?rgs_url=<host>&sessionID=<id>`; both win over config. |
| Mock Stake RGS  | `single` in dev, e2e and staging. No `rgs_url` in the URL, so the client uses `VITE_API_BASE_URL`.           |
| Multiplayer RGS | `multi`, at `VITE_API_BASE_URL`. Launched with `?sessionToken=`, or in dev by minting a session.             |

The default mode is baked into the client build; only the switch changes it at runtime.

## Starting a new game

This repo is the finished Dice Magic, not a template any more. To fork a different game from it, [docs/NEW_GAME.md](docs/NEW_GAME.md) is the checklist from the original boilerplate; the SDK game (`math/games/dice_magic/`) and the simulation (`server/src/sim/`) are what you would replace.

## Scripts

| Script             | What it does                                                    |
| ------------------ | --------------------------------------------------------------- |
| `pnpm dev`         | Client (Vite) and mock server together                          |
| `pnpm test`        | Vitest in watch mode (`pnpm exec vitest run` for a single pass) |
| `pnpm test:server` | The mock server's own tests (`node --test`)                     |
| `pnpm math:setup`  | Create the Math SDK's Python venv (once)                        |
| `pnpm math:rounds` | Run the dice physics into rounds for the Math SDK (minutes)     |
| `pnpm math:books`  | Build books + tuned lookup tables into `server/data/`           |
| `pnpm e2e:test`    | Playwright, desktop + mobile, three browsers                    |
| `pnpm lint`        | ESLint                                                          |
| `pnpm build`       | Typecheck and production build                                  |
| `pnpm storybook`   | The UI kit's stories                                            |
| `pnpm format`      | Prettier                                                        |

## Layout

```text
src/                 the client — nine closed directories (see .claude/docs/ANIMO.md)
  api/               the only code that knows the backends' wire shapes (stake.ts, multiplayer.ts)
  components/        one directory per component; `system/` holds the headless controllers
  game-ui/           the vendored UI kit (buttons, inputs, modal, …) and its design tokens
server/              the mock RGS: /wallet/* API, Math SDK book picking, physics sim, debug controls, openapi.yaml;
                     multiplayer/ is the multiplayer RGS (SERVER_MODE=multi)
math/                the vendored Stake Math SDK and our game (games/dice_magic)
e2e/                 Playwright specs
docs/                architecture and the new-game checklist
.claude/             Claude Code config and the Animo skills
```

## Debug controls

With `VITE_DEBUG=true` (the dev default) a dock appears top-right: pin the winning colour, reset the wallet, drop the session. The server only registers `/api/debug/*` when `NODE_ENV` isn't `production`. The API reference is at `http://127.0.0.1:4201/docs` while the server runs.
