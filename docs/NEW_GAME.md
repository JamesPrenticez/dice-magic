# Starting a new game

Copy the repo (GitHub "Use this template", or clone and drop `.git`), then work down this list. Run the checks in
`CLAUDE.md` after each step — the template's tests are the safety net, so change them with the code rather than
deleting them.

## 1. Rename

- `package.json` → `name`
- `src/constants/config.ts` → `GAME_ID` (prefixes every localStorage key) and `GAME_TITLE`
- `index.html` → `<title>`; `public/favicon.svg`
- `server/openapi.yaml` (`info.title`) and the `<title>` in `server/src/routes/docs.ts`
- `.env.example` → `CORS_ORIGIN` for the deployed client

## 2. Define the round — server first

The server owns the maths; nothing the client does can change an outcome.

- `server/src/constants.ts` — the odds. The placeholder is a weighted multiplier table returning 96%.
- `server/src/rounds.ts` — the `Outcome` type and `rollRound`. Keep `rollRound` pure and deterministic in
  `(serverSeed, clientSeed, nonce)`: `POST /api/game/verify` replays it, and it must never read debug state.
  Draw everything from the one `byteStream` so a round is reproducible from its seeds.
- `server/src/routes/game.ts` — `validateStake` is the bet validation. If the player chooses more than a stake
  (lines, volatility, a bet type), validate it here, store it on the `Round`, and return it from `/current` only if
  the client needs it to resume.
- `server/src/routes/debug.ts` and `debug-state.ts` — how a developer pins an outcome. Change `ForcedOutcome` to
  whatever the game needs to be forced (a symbol, a bonus, a jackpot).
- `server/src/rounds.test.ts` — set `TARGET_RTP`. It checks the table's RTP and that a long simulation lands on it.
- `server/openapi.yaml` — keep it in step with the routes in the same commit.

## 3. Mirror it on the wire — client

- `src/types/api.ts` — `StartMessage` (what the player chooses) and `Outcome` (what the server decided).
- `src/api/index.ts` — only if a new endpoint appears. It is the one file that knows the `{ message }` envelope.
- `src/stores/betStore.ts` — hold the new bet choices; `toWireStart` is where they become wire values.
- `src/stores/roundStore.ts` and `src/components/system/roundRecovery.ts` — `RoundSnapshot` mirrors the server's
  round; extend both together or a reload mid-round won't resume.

Money is always a decimal string on the wire, and the client holds no odds or prices (§37).

## 4. Present it

- Replace `src/components/placeholder-scene/` with the game's scenes and register them in the `scenes` map in
  `src/App.tsx`. Scenes draw what `roundStore` says; they never decide anything.
- `App.tsx` runs the round loop: `openRound()` → present → `land()` → `closeRound()`. The placeholder presents for a
  fixed `PRESENT_MS`; a real game replaces that effect with its own sequence and calls `land()` when it ends.
- `src/components/result-modal/` is the placeholder win presentation.
- Assets go in `src/assets/` and are listed in `src/constants/manifest.ts` so the loading screen waits on them
  (`src/assets/ui/*` is picked up automatically for DOM-only images). Sounds go in `src/utils/sound.ts`; the cues
  are in `src/components/system/AudioSync.tsx`.
- Cross-store effects belong in `src/components/system/StoreSync.tsx`, never in a store.

## 5. Make it look like the game

- Colours and fonts: `src/styles/colors.css`, `src/styles/fonts.css` (the template ships Aronui and Otomanopee One).
- The UI kit's tokens: `src/game-ui/styles/tokens.css`.
- `src/components/bottom-bar/` — the bar's layout works from phone portrait to desktop. Add the game's bet controls
  beside `BetSection`; swap the face of `CallToActionSection` for the game's button art. `play-mode-section.tsx`
  (autoplay, turbo) and `menu-section.tsx` are placeholders that do nothing yet.
- `src/components/loading-screen/` — replace the text title with the logo.
- The `tutorial` phase exists in `gameStore` but nothing enters it; wire it up in `useGameBootstrap` if the game
  has one.

## 6. Debug dock

`src/components/debug-dock/` and `src/components/system/debugController.ts` talk to `/api/debug/*`. Add the game's
own controls there (the dock is only mounted with `VITE_DEBUG=true`).
