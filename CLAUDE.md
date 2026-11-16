@.claude/docs/ANIMO.md

# CLAUDE.md

<!-- Project-specific architecture, commands, and conventions go below. -->

This is **Dice Magic**: four server-simulated D20s are thrown into a 40 cm wall-less arena, and every player bets
on one colour of the same shared round. Score = face − distance from the centre (cm); the highest surviving score
wins. It grew out of the `game-template` boilerplate. The build plan is [docs/BUILD-PLAN.md](docs/BUILD-PLAN.md), the
design is [docs/DICE-MAGIC-SPEC.md](docs/DICE-MAGIC-SPEC.md).

- Architecture and the rules for working in it: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (§40 is the short
  list — the client presents, the server decides).
- The physics is `server/src/sim/` (versioned `PHYSICS_V1`; never edit a published version, add a new one). The
  round loop, bets and settlement are `server/src/roundLoop.ts`; the odds are `WIN_MULTIPLIER` in
  `server/src/constants.ts` and nowhere else. `pnpm simulate` runs the 100k-round statistics.
- The die's face table exists on both sides (`server/src/sim/d20.ts`, `src/components/dice-scene/dieGeometry.ts`);
  a test on each pins the same numbers — change one and you must change the other.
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
