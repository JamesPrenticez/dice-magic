# Dice Magic

A boilerplate for server-authoritative casino-style games: a React + Pixi client, a mock game server that behaves like a real RGS, and the tooling around them. Start a new game by copying this repo — don't build on top of it in place.

It ships a deliberately dull placeholder game: pick a stake, press **Play**, the server rolls a multiplier from a small table, a card spins on the canvas, and a result modal shows what it paid. Every layer of a real game is exercised (session, bet, round, payout, balance, recovery, provably-fair seeds) so replacing the placeholder with the real thing is a matter of swapping pieces, not wiring.

> **The client presents. The server decides.** See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Quick start

```bash
pnpm install
cp .env.example .env     # optional — everything has a dev default
pnpm dev                 # client on :4200, mock server on :4201
```

Needs Node 24 (the server runs TypeScript natively) and pnpm 10.

## Starting a new game

Follow [docs/NEW_GAME.md](docs/NEW_GAME.md). The short version: rename it (`GAME_ID`, `GAME_TITLE`, `package.json`), define the round on the server (`server/src/constants.ts`, `rounds.ts`) and on the wire (`src/types/api.ts`), then replace `PlaceholderScene` with the game's scenes.

## Scripts

| Script             | What it does                                                    |
| ------------------ | --------------------------------------------------------------- |
| `pnpm dev`         | Client (Vite) and mock server together                          |
| `pnpm test`        | Vitest in watch mode (`pnpm exec vitest run` for a single pass) |
| `pnpm test:server` | The mock server's own tests (`node --test`)                     |
| `pnpm e2e:test`    | Playwright, desktop + mobile, three browsers                    |
| `pnpm lint`        | ESLint                                                          |
| `pnpm build`       | Typecheck and production build                                  |
| `pnpm storybook`   | The UI kit's stories                                            |
| `pnpm format`      | Prettier                                                        |

## Layout

```text
src/                 the client — nine closed directories (see .claude/docs/ANIMO.md)
  api/               the only code that knows the wire envelope
  components/        one directory per component; `system/` holds the headless controllers
  game-ui/           the vendored UI kit (buttons, inputs, modal, …) and its design tokens
server/              the mock game server: sessions, rounds, RNG, debug controls, openapi.yaml
e2e/                 Playwright specs
docs/                architecture and the new-game checklist
.claude/             Claude Code config and the Animo skills
```

## Debug controls

With `VITE_DEBUG=true` (the dev default) a dock appears top-right: pin the next rounds to a multiplier, reset the wallet, drop the session. The server only registers `/api/debug/*` when `NODE_ENV` isn't `production`. The API reference is at `http://127.0.0.1:4201/docs` while the server runs.
