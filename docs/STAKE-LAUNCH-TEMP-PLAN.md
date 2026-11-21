# Stake Engine launch — working plan (temporary)

Working checklist for getting Dice Magic approved on Stake Engine (single player only; multiplayer stays on our own
RGS). Delete this file once everything is ticked. It replaces the "Backlog — Stake Engine launch prep" in
[BUILD-PLAN.md](BUILD-PLAN.md), which was written before the docs were read.

**Source:** Stake Engine docs at `stake-engine.com/docs/...`, rendered 2026-11-22: `rgs`, `rgs/wallet`,
`approval-guidelines/*` (submission-checklist, rgs-communication, front-end-communication, math-verification,
game-replay-requirements, jurisdiction-requirements, general-disclaimer, game-tile-requirements, quality-rankings),
`math/math-file-format`, `faq`, `distribution`, `ai-review`. The approval requirements page itself is login-only, so the
list below comes from the pages around it.

Legend: `[ ]` to do · `[x]` done · **BLOCKER** = a reviewer will fail the game on it.

---

## 0. Decisions to make first

- [ ] **Distribution: "Only on Stake"** (docs recommend it: 10% GGR, full promotion). Fixed at submit; cannot move to the
      network later. Multiplayer stays out either way.
- [ ] **Freeze the math before submitting.** Once live, math is locked ("retuning is not allowed, even with the same
      RTP"; only confirmed-bug fixes). The bonus payouts we just added (3.22x / 5x / 7x / 50x) are the final numbers.
- [ ] **Autoplay / turbo: build or delete?** Today they are placeholder buttons (see 3.2). Recommendation: delete them;
      the docs don't require either, and autoplay brings a confirm-dialog requirement.
- [ ] **Languages:** English only is allowed. Must fall back to English for any other `lang` (see 2.3).

---

## 1. RGS contract — what the docs confirm (closes BUILD-PLAN "unconfirmed" items)

| Our open question                      | Answer from the docs                                                                                                                       |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `round` field names                    | `betID, amount, payout, payoutMultiplier, active, mode, state[]` (+ `event` on authenticate resume)                                        |
| `payoutMultiplier` decimal or integer? | **Decimal** on the RGS (`amount 100000`, `payoutMultiplier 2`, `payout 200000`). The _book/lookup table_ holds hundredths (`200` = 2x).    |
| Error body                             | `{ "error": "ERR_VAL", "message": "..." }`. Codes: `ERR_VAL` 400, `ERR_IPB` 400, `ERR_GLE` 400, `ERR_ACT` 429, `ERR_GEN` 500.              |
| Other failures                         | Plain `400 Bad Request` (bad JSON/types/malformed session); **`423` on `/wallet/play`** = bets paused (maintenance); `429` on demo launch. |
| Money                                  | Integer JSON numbers, 6 decimals (`1000000` = 1.00).                                                                                       |
| Auth required first                    | Every other endpoint returns `400 ERR_VAL` until `/wallet/authenticate` was called.                                                        |
| One active round                       | `/wallet/play` during an active round → `400 ERR_VAL`.                                                                                     |

Code/mock mismatches found (all done 2026-11-22):

- [x] **`ERR_IS` does not exist.** The client and mock now use `ERR_VAL`. Because `ERR_VAL` also means a bad amount or a
      round already active, the client treats it as a dead session only on `/wallet/authenticate` and
      `/wallet/balance`; on `/wallet/play` it keeps the session ([stake.ts](../src/api/stake.ts), `isStaleSession`).
- [x] Player messages for `ERR_GLE`, `ERR_ACT`, `ERR_GEN`, `ERR_VAL` and a 423 (bets paused, no body):
      [betErrorMessage.ts](../src/utils/betErrorMessage.ts), with a test.
- [x] Mock `/wallet/authenticate` returns the full documented shape (`betLevels`, `gameModes`, `user`, every
      `jurisdiction` flag) and omits `round` when there is none. (Rewriting it for tests, e.g. short `betLevels`, is
      still to do under section 7 when the e2e specs are written.)
- [x] Mock refuses every call before authenticate with `ERR_VAL`; an amount outside the bet levels is `ERR_VAL`
      (`invalid amount`), not `ERR_GLE`.
- [x] Mock triggers: `POST /api/debug/simulate {playError: "ERR_GLE" | "ERR_ACT" | "PAUSED" | null}` makes every
      `/wallet/play` fail as the real RGS can (`PAUSED` is a bodiless 423; balance and end-round keep working).
- [x] `ARCHITECTURE.md` and `server/openapi.yaml` updated to match.

Checks: `tsc`, `pnpm lint`, vitest (331) and `pnpm test:server` (113) all pass. e2e not run yet.

---

## 2. Launch parameters and RGS communication (approval: RGS communication)

### 2.1 `rgs_url`

- [ ] **BLOCKER — no silent fallback.** [stake.ts:57](../src/api/stake.ts#L57) falls back to `API_BASE_URL`
      (`http://127.0.0.1:4201`) when `rgs_url` is missing. Reviewers launch with an invalid `rgs_url` and expect a
      connection/authentication **error screen**. In the Stake build there must be no fallback at all. Keep the dev
      fallback behind `import.meta.env.DEV` or the dev flag only.
- [ ] Accept `rgs_url` with or without a scheme (docs say bare host; the review prompt says add `https://` only if
      missing).
- [ ] Every call (including `GET /bet/replay/...`) goes to `rgs_url`. Grep for any other host.
- [ ] Show a clear error when authenticate fails or the host is unreachable.

### 2.2 Bet levels — **BLOCKER**

- [ ] The bet selector uses a hardcoded `CHIP_VALUES` ([bet-section.tsx](../src/components/bottom-bar/bet-section.tsx),
      `betStore`); `RgsBetConfig` is typed but never read. Docs: "The frontend must use these values and never hardcode
      them". A JPY session (min 10 units) fails `/play` today.
  - [ ] Read `config.betLevels` / `minBet` / `maxBet` / `stepBet` / `defaultBetLevel` from authenticate, convert micro →
        display units at the boundary, feed them to `BetInput`.
  - [ ] Min and max levels must be selectable; steps follow `stepBet` or `betLevels`.
  - [ ] Ignore per-mode `gameModes[].maxBet` (FAQ: use the top-level values for every mode).
  - [ ] Start on `defaultBetLevel`.
  - [ ] **Resume restores the active round's `amount`**, not `defaultBetLevel`.
- [ ] Bet money is held as integer cents ([formatMoney.ts](../src/utils/formatMoney.ts), Rule 6b). Bet levels in
      JPY/BTC don't fit cents: move the stake to micro-units (or decimal-safe) end to end.

### 2.3 Currency and language

- [ ] **BLOCKER — currency formatting throws.** [formatMoney.ts](../src/utils/formatMoney.ts) and
      [Balance.tsx:77](../src/components/balance/Balance.tsx#L77) use `Intl.NumberFormat(..., {style:"currency"})`, which
      throws `RangeError` for USDT, TRUMP, XSC, XGC (not 3 letters), and `formatMoney` assumes 2 decimals (JPY 0, BTC 6,
      KWD 3). Replace with the docs' `CurrencyMeta` table + `DisplayBalance` helper (symbol, decimals, placement,
      unknown-code fallback = code after the amount).
- [ ] **Sub-cent payouts** shown with enough precision to match the RGS amount ([stake.ts:77](../src/api/stake.ts#L77)
      `toFixed(2)` truncates BTC wins).
- [ ] Reviewers test USD, EUR, CAD, MXN, JPY, USDT, BTC, plus XSC and XGC in social mode (no `$` prefix on SC/GC).
- [ ] Read `lang`; unsupported or empty → English; nothing corrupts for `ar`, `ja`, etc. No in-game language switcher
      (FAQ).
- [ ] Read `currency`, `device`, `social`, `demo` from the URL (only `rgs_url`/`sessionID` are read today).

### 2.4 Rounds

- [ ] Never send `/wallet/play` when the balance is below the bet; show an insufficient-balance message.
- [ ] Only call `/wallet/end-round` when `round.active` is true. A 0x round is closed by the RGS. Check we use
      `active`, not `payout > 0` ([stake.ts:92](../src/api/stake.ts#L92)).
- [ ] After a reload mid-round, resume from `round` in authenticate. Optionally record progress with `/bet/event`
      (≤ 32 bytes); not required.
- [ ] No console logging of game info and no network errors in a normal session.

### 2.5 Static bundle / XSS

- [ ] **BLOCKER — Google Fonts.** [index.html:7-10](../index.html#L7) loads Cinzel and Inter from `fonts.googleapis.com`.
      "All images and fonts must be loaded from the Engine CDN" and external fetches log console errors. Self-host the
      fonts (`@fontsource` or files in `src/assets`) and delete the `<link>`s.
- [ ] Relative asset paths (`base: "./"` in Vite): the FAQ says absolute paths give a black screen on Engine.
- [ ] Grep the build for any other `http(s)://` host (audio, textures, analytics).
- [ ] Stake build = `VITE_GAME_MODE=single`, no mode toggle, no multiplayer code, no HMAC `/api/session` leftovers
      (BUILD-PLAN backlog #3). Static files only; nothing from `server/` ships.

---

## 3. Front-end requirements (approval: Front-end communication)

### 3.1 Display

- [ ] No scrolling in the game frame; **double-tap zoom disabled** ([index.html:6](../index.html#L6) has no
      `user-scalable=no` / `maximum-scale=1`; add that and `touch-action: manipulation`).
- [ ] **Popout S and L** (Stake mini-player): the board must not distort in a small frame. Test at roughly 400x225.
- [ ] Mobile: common devices, all controls usable. Reviewers test four screen sizes.
- [ ] No Stake Engine loader/logo/splash at any time; no Stake branding in assets.
- [ ] Unique audio and visual assets (not the web-sdk samples).

### 3.2 UI components

- [ ] **BLOCKER — Spacebar mapped to the bet button** (honour `jurisdiction.disabledSpacebar`). Not implemented.
- [ ] **Autoplay/turbo placeholders** (do-nothing buttons): remove, or implement. If autoplay stays it needs a confirm
      dialog and may never chain bets from one click. Honour `jurisdiction.disabledAutoplay`, `disabledTurbo`,
      `disabledSuperTurbo`. A fastplay mode must keep wins legible.
- [ ] Balance always visible; final win shown for non-zero payouts; sound off option (exists in
      [audio-section.tsx](../src/components/bottom-bar/audio-section.tsx): confirm it silences _everything_).
- [ ] Bet size changeable and all `betLevels` usable (see 2.2).
- [ ] "Any bet mode costing more than 2x the base bet must confirm": N/A, every mode costs 1x. Say so in review notes.
- [ ] A **User Interface guide** describing each button (the tutorial/game-info may cover it: verify, and describe the
      menu/replay buttons).

### 3.3 Game information screen ([GameInfoModal.tsx](../src/components/game-info/GameInfoModal.tsx))

Must contain: detailed rules, RTP of every mode (we show 96.3% per colour), max win per mode (50x), cost of each
mode, all payouts and special values (3.22x / 5x / 7x / 50x, tie split, all-eliminated refund), and the **general
disclaimer verbatim in meaning** (already pinned by a test: re-check it matches the current template ending
"TM and © 2026 Engine"). If any bet-replay choice cannot be reproduced, say so; ours replays the stored round.

- [ ] Re-verify each item against the live text once the build is final.
- [ ] Update if autoplay/turbo are kept.

### 3.4 Social mode (required before release; releases on stake.us)

- [ ] Detect with `social=true` (not the jurisdiction flag). English only in social mode.
- [ ] No restricted words anywhere player-facing in social mode: UI labels ("Bet" button/label), menu, tutorial, game
      info, errors, loading, tooltips, replay window. Replacement table in the docs (`bet` → `play`, `stake` → `play
    amount`, `pay`/`pays`/`payout` → `win`/`wins`, `cash`/`money` → `coins`, `balance` is allowed, `wager` → `play`,
      `buy` → `play`, `currency` → `token`, `paid` → `won`). The game info screen uses "stake", "payout" and "pays" a lot.
- [ ] **Mode names** must not contain buy/bet/pay and must match across game, replay and math files (ours are the colour
      names: fine).
- [ ] Add a `sweeps_en` text set and switch on `social`.
- [ ] Works with XSC (SC) and XGC (GC).

---

## 4. Bet replay (mandatory; approval: Game replay)

We have `?replay=true` and `GET /bet/replay/...`. Check it against the docs:

- [ ] Params: `replay, game (UUID), version, mode, event, rgs_url` required; `currency, amount, lang, device, social,
    demo` optional and must still work when missing or invalid.
- [ ] Fetch `GET https://{rgs_url}/bet/replay/{game}/{version}/{mode}/{event}`; response `{payoutMultiplier,
    costMultiplier, state?}`; unknown → plain **404** (show an error message).
- [ ] **No session calls at all**: no authenticate, balance, play or end-round.
- [ ] Loads automatically, shows a **Play** button, then plays the full animation with sound; **Play Again** afterwards;
      results stay visible.
- [ ] Bet controls hidden; **no route from replay into real play**.
- [ ] Show bet cost, cost multiplier, payout and win amount (`amount x costMultiplier` = real cost).
- [ ] Fits Popout S. No restricted words in social mode.
- [ ] Reviewers will ask for event IDs for: normal win, big win, max win (50x on a 20 in the bullseye), loss. Our
      mapping from the book `id` to an event ID needs to line up with what Stake's replay endpoint uses.

---

## 5. Math package (approval: Math verification + math file format)

Publish files are in `math/games/dice_magic/library/publish_files/` (four modes, 76 MB).

- [ ] `index.json`: each mode has `name` (≤ 32 chars, letters/digits/`-`/`_`, unique ignoring case), `cost` ≥ 1,
      `events`, `weights`. Check ours reads exactly this shape; keep ≤ 20 modes (we have 4).
- [ ] Lookup tables: no header, three uint64 per row, payout in **hundredths** (`322` = 3.22x), at most 2 decimals; the
      third column must equal each book's `payoutMultiplier` (hash-compared on publish). Sum of weights fits uint64.
- [ ] Books: `.jsonl.zst`, each line `{id, events[], payoutMultiplier}`, ≤ 1 MiB per round, file < 4 GiB, mode < 10M
      events (ours are tiny).
- [ ] **Critical tests** (the submit form blocks on these):
  - [ ] Cheapest mode cost = 1.0x (ours 1.0 for all).
  - [ ] Std deviation of every 1.0x mode ≥ 0.6.
  - [ ] RTP of every mode within 96.0%-96.7% (we have 96.3% per colour; recompute from the lookup table, not from the
        config).
  - [ ] Max payout ≤ 1,000,000x; cost ≤ 50,000x.
  - [ ] A bet-level template must fit.
- [ ] **Non-critical tests** (failing only cuts bet limits): tail probabilities, CVaR, ETL. At a 50x max win we should
      pass all six classes; confirm with the portal's report.
- [ ] Hit-rate: Stake wants non-zero wins no rarer than 1 in 50 (each colour wins 25%, fine), no dominant repeated
      result, intermediate wins between small payouts and the max, and the max win "realistically obtainable". Known
      weakness: 23 of 5,000 sample rounds are a max win, so rounds repeat. Decide whether more rounds are worth the
      size/memory cost (see BUILD-PLAN Risks).
- [ ] Mock server must keep serving these same books so what we test matches what Stake serves.

---

## 6. Assets and listing (Studio, not code)

- [ ] **Game tile 3:4** (exports 408 x 546) and **cover art 16:9** (640 x 360), built in the Studio Media editor; bright
      artwork, no extra text, no multipliers ("1000x", "NEW").
- [ ] Game title: unique, not confusingly like an existing Stake game, no `&`, apostrophes or accents; fixed after release.
- [ ] Short description blurb for the submission form.
- [ ] Studio logo (white, one colour, transparent) in team settings.
- [ ] Original game, no Stake branding or IP issues, nothing child-appealing.

---

## 7. Test, upload, submit

1. [ ] **Run Stake's own self-check:** download `https://stake-engine.com/docs-content/prompt.md` and run
       `claude "Follow the instructions in prompt.md and review this game."`. It audits guidelines by ID and tests the
       exact reviewer cases (rewritten bet levels, interrupted round, zero balance, invalid `rgs_url`, four screen sizes).
       The prompt text is saved in the session scratchpad under `stake/_docs-content_prompt.md.txt`.
2. [ ] Add e2e specs for the new behaviour (bet levels from config, invalid `rgs_url`, non-USD currencies, spacebar,
       social mode, replay flow). Run `desktop-chrome` plus Firefox, Safari and mobile projects.
3. [ ] Manual pass: full flow, reload mid-round, win/loss, replay, popout size, USD/JPY/BTC/XSC, `lang=ja`.
4. [ ] `pnpm lint`, `tsc --noEmit`, vitest with coverage, `pnpm test:server`, `pnpm build`.
5. [ ] **Studio:** create the game, upload math (`publish_files`) and the front-end build (full `dist`, `index.html` plus
       assets); publish a front version and a math version; check the critical-test report and bet-level template.
6. [ ] Test with the Studio share link and play modal (including its Social Mode toggle).
7. [ ] **Submit** (one open review at a time until the first game is live). Three reviewers score 0-3 stars; average ≥ 2
       passes; below that the thread locks for 3 days. Only 3-star games reach New Releases/Slots/Burst, so game
       polish matters: the docs name basic win animations, plain game info and shallow concepts as the usual misses.
8. [ ] Fix review findings by publishing a new version and posting once in the thread (every message moves the game
       back in the queue; do not request a re-rating for fixes).

---

## Suggested order of work

1. Section 1 mock/code fixes (`ERR_VAL`, full authenticate config) so everything after is tested against the real shape.
2. 2.1 + 2.2 + 2.3 (rgs_url, bet levels, currency): the biggest rewrites; touch money handling everywhere.
3. 2.5 fonts and bundle, 3.1 viewport/zoom, 3.2 spacebar and autoplay/turbo decision.
4. 3.4 social mode text, then 3.3 game info re-check.
5. 4 replay audit, 5 math audit.
6. 7 self-check prompt, e2e, then Studio upload.
