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
  api/               the only code that knows Stake's RGS wire shapes
  components/        one directory per component; `system/` holds the headless controllers
  game-ui/           the vendored UI kit (buttons, inputs, modal, …) and its design tokens
server/              the mock RGS: /wallet/* API, Math SDK book picking, physics sim, debug controls, openapi.yaml
math/                the vendored Stake Math SDK and our game (games/dice_magic)
e2e/                 Playwright specs
docs/                architecture and the new-game checklist
.claude/             Claude Code config and the Animo skills
```

## Debug controls

With `VITE_DEBUG=true` (the dev default) a dock appears top-right: pin the winning colour, reset the wallet, drop the session. The server only registers `/api/debug/*` when `NODE_ENV` isn't `production`. The API reference is at `http://127.0.0.1:4201/docs` while the server runs.
