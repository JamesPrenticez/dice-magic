@.claude/docs/ANIMO.md

# CLAUDE.md

<!-- Project-specific architecture, commands, and conventions go below. -->

This is **Dice Magic**, copied from the `game-template` boilerplate. The placeholder game (`PlaceholderScene`, the multiplier table
in `server/src/constants.ts`) still exists only to exercise the full round loop until it is replaced.

- Architecture and the rules for working in it: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (§40 is the short
  list — the client presents, the server decides).
- Starting a game from the template: [docs/NEW_GAME.md](docs/NEW_GAME.md).
- Per-game values live in `src/constants/config.ts` (`GAME_ID`, `GAME_TITLE`); every localStorage key derives
  from `GAME_ID`.
- The UI kit is `src/game-ui` (`@game-ui`, tokens in `src/game-ui/styles/tokens.css`, namespace `--ui-*`).

## Checks

All of these pass on the template and should still pass after any change:

```bash
pnpm lint
pnpm exec tsc --noEmit
pnpm exec vitest run --coverage
pnpm test:server
pnpm build
```

`pnpm e2e:test` boots the real client and server; `--project=desktop-chrome` is enough locally.

## Finishing a build step

When a self-contained, verified chunk of work is done, end the reply with a one-line commit message. Subject
only, no body. Propose it only; don't run `git commit` unless asked.

- Format: `<type>: <subject>` — imperative, lowercase, no trailing period, under 90 chars
  (`animo-git-conventions`).
