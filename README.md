# Dice Magic

A casino game for Stake Engine. Four coloured D20 dice are thrown into a 40 cm arena with no walls; a deterministic physics simulation decides where each lands and which face is up. Score = the face − the die's distance from the centre (cm), the highest surviving score wins, and each bet on one colour is dealt its own pre-simulated round (a Stake Math SDK "book"), replayed in a Three.js arena. Built on a React client and a mock RGS that speaks Stake's wallet API.

> **The client presents. The server decides.** See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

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
