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
      RTP"; only confirmed-bug fixes). The current payouts (3.22x / 5x / 7x / 50x) are up for revision first: see 5.0.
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

### 5.0 Revise RTP and payout multipliers (do this early, once: see "Suggested order")

Why early: math is locked once the game is live, regenerating the books rewrites four ~19.6 MB files in `server/data`
(about 78 MB added to git history each time), and these numbers are pinned in many places, so every later change
costs more.

- [ ] **Redesign for excitement (2026-11-22 direction; experiments done, nothing built yet).** Two game modes at
      load-in, each with the four colours (8 math modes): **Winner Takes All** and **Podium Finish**. The mode
      explanation replaces the tutorial screen. Parlay was dropped. Extra payout channels: **face tiers**, **distance
      tiers**, **knock-outs**, **golden die**. Aim: a slots-like hit rate (WTA ~25%, Podium higher and steadier), 2nd
      place returns about the stake, sub-stake returns shown plainly (no win fanfare).
  - [x] Measured on the 5,000 existing rounds: 46% of rounds lose a die, all self-inflicted over-throws (0 of 2,292
        followed a die-die contact). With real contact logging (not 30 Hz keyframes, which miss impacts) knock-outs
        happen in about 1.5% of rounds today: too rare to notice.
  - [x] **Knock-out physics (PHYSICS_V2 candidate, revised 2026-11-22):** the arena **stays 20 cm radius** and scoring
        stays `face - distance` (easy mental maths). Instead the **dice get bigger** (circumradius 1.2 -> 2.0 cm; a real
        D20 is about 2 cm, so V1's die was undersized) and throws are **targeted lobs**: the target point is still drawn
        from the seed, but the throw speed is computed so the die lands on it (about +-20% jitter) instead of a random
        power. Settings: `diceRadius 2.0`, `startRadius 24` (was 26), `aimRadius 6` (unchanged), `liftSpeed [170,290]`
        (80-220), `restitution 0.15` (0.3), horizontal speed = distance / flight time x (0.8..1.2). On 12,000
        same-seed rounds: knock-out in **9.3%** of rounds (baseline 1.5%), 0.56 dice eliminated per round (baseline
        0.45), dice meet in ~63% of rounds (baseline 24%). Within 2 cm of the centre = 4.9% of surviving dice (V1: 2.7%).
        Rejected: arena 10-14 cm (more knock-outs but 0.5-1.0 self-eliminations per round, and it breaks the 20 cm
        maths); tuning speed or friction alone (caps near 2.5% knock-outs).
  - [x] **Throw style revised after seeing the lob preview (2026-11-22): the lob looked like an underarm toss.** The V2
        candidate is now a **low, fast, flat throw aimed at a die already on the board** (the seed picks which; the first
        thrower aims at the centre). Settings on top of the above: `liftSpeed [40,100]` (80-220), `startHeight 5`,
        `startRadius 22`, `friction 0.8`, throw speed = distance / flight time x (0.92..1.08). On 800 same-seed rounds:
        knock-out in **24%** of rounds, 0.45 self-eliminations per round, all four dice out in under 1%, dice meet in
        ~98% of rounds. Tuning: a lower or faster throw (lift 20-60) makes 2 dice per round fall off on their own;
        a higher lift (60-140) lowers knock-outs to ~21%; extra damping to 17%. Needs a launch-time target in the sim
        (V1 draws throws before the world runs), so the throw record carries a `pick` and the world resolves the target
        at launch. Knock-outs at ~1 in 4 rounds are frequent for a "bonus": the payout, not the physics, should keep
        them special. Payout tiers must be re-tuned on these rounds (dice now cluster near the centre).
  - [x] **Mixed throw types (2026-11-22, after asking for more variety):** the seed picks a type per throw: **lob**
        (high soft arc to the centre, 25%), **roll to the middle** (medium arc, gentle, lands and settles, 25%) and
        **strike** (low fast flat throw at a die already on the board, 50%). Lift: lob [170,290], middle [100,160],
        strike [40,100]; throw speed = distance / flight time with +-15% (lob) or +-8% error. On 800 same-seed rounds:
        knock-out in **15%** of rounds, 0.35 self-eliminations per round, 40% of rounds lose a die, all four out 0.1%.
        Strikes cause most knock-outs (93 of 134), lobs and middle rolls cause some by landing on a resting die. A flat
        fast throw to the centre (no target) is bad: 0.85 self-eliminations per round, so the "middle" throw is gentler.
        Other mixes tried: 20/20/60 -> 17% knock-outs, 40/30/30 -> 12%, 30/40/30 -> 11%.
  - [x] **Commentary on the throw types (client, done 2026-11-22):** a line under the heading while the dice roll:
        "Green fires straight at Red!", "Purple lobs it high towards the middle", "Blue knocks Green out of the arena!",
        "Red overshoots and falls off the edge". Pure function [commentary.ts](../src/utils/commentary.ts) (tested) read by
        [RoundHud.tsx](../src/components/round-hud/RoundHud.tsx). **Data contract for the real pipeline:** the `diceRound`
        event gains optional `throws: [{colour, kind: lob|drive|strike, target?}]` (in throwing order) and
        `knockouts: [{by, victim, at}]` (seconds into playback), typed in `src/types/api.ts`. Old books without them just
        show no commentary. The preview books carry both; the real generator (`generate-rounds.ts`, the SDK game code that
        builds the event, `server/src/books.ts`) does not emit them yet. Display-only, so no e2e spec.
  - [x] **PHYSICS_V2, throw types, knock-outs and commentary are now in the game (2026-11-22).** `server/src/sim/`
        (`PHYSICS_V2`, aimed throws, strike retargeting at launch, a contact log for knock-outs), `rounds.ts`,
        `generate-rounds.ts` (V2; re-rolls the ~1 in 500 rounds that never settle or run over 8 s), the commentary, and
        the client die size by physics version. V1 is unchanged (pinned by a hash test). The real implementation matches
        the experiment: 14.7% of 5,000 rounds have a knock-out, 0.39 dice a round fall off alone. Books regenerated:
        RTP 96.30% per colour, each colour wins 25%. **Not done yet:** the payout redesign (modes, face/distance tiers,
        knock-out bonus, golden die) still uses the old 3.22x / 5x / 7x / 50x payouts. e2e replay ids updated for the
        new books (red: 3 plain, 50 twenty, 20 bullseye, 247 max; green 1 loss).
  - [x] **Payout prototype** over 12,000 V2-candidate rounds (base prize solved for RTP 96.3%):
    - **Winner Takes All:** pays only the winner (ties split) a base about 2.05x plus face tiers (20 +2.0x, 15-19
      +0.3x), distance tiers (within 2 cm +5x, 5 cm +0.6x, 8 cm +0.2x) and the golden-die multiplier (70% x1.5, 25% x2,
      5% x5 on the golden die's payout; a random colour each round). Hit rate 25%, std dev 2.1, 1 in 24 pays 5x or
      more, 1 in 112 pays 10x or more, 1 in 2,000 pays 20x, max seen 45x. Without the golden die the max seen is only
      10x: the golden die is what makes the big wins reachable.
    - **Podium Finish (a completely separate mode from Winner Takes All; pays the top 3):** 1st about 1.8x, 2nd 0.8x,
      3rd 0.2x, plus 0.2 of the side bonuses and the golden die. Hit rate 77%, but 43% of bets return less than the
      stake; std dev 1.15; 1 in 8 pays 2x or more; max seen 16x. A steady low-volatility mode.
    - Knock-out bonus 0.6x per knock-out your die causes (cap 2) is in both. Numbers are a first pass, not final.
  - [ ] Caveats to resolve before building: (1) PHYSICS_V2 needs bigger dice in the client scene (`dieGeometry.ts` must stay
        in step with the server's face table and radius), new start positions and a camera check; the arena itself does
        not change. (2) Replace the keyframe-based knock-out detector with a real contact log in the V2 sim
        output (the scratchpad experiment instruments a copy of `world.ts`; V1 is untouched). (3) 8 modes means 8 books
        files (~20 MB each now): check Render's memory, consider smaller keyframes or fewer rounds per mode. (4) WTA's
        top end is thin: tune tiers so the 50x-class win lands about 1 in 5,000-10,000.
  - [ ] Throwaway scripts are in the session scratchpad (`scratchpad/exp/` instrumented sim copy, `ko2.ts`, `gen.ts`,
        `proto.py`, rounds in `rounds_p.jsonl`); promote the V2 config and payout code into the repo once approved.
- [ ] **Decide what to change and why** (needs your input): the current numbers are plain 3.22x, 5x on a 20, 7x in the
      bullseye (within 2 cm of centre), 50x for a 20 in the bullseye, RTP 96.3% per colour, each colour wins 25%.
      Open questions: is 50x max win enough excitement for a 3-star rating (the docs say bonus features and depth
      matter); should any payout change; should RTP sit nearer the middle of 96.0%-96.7% for safety margin.
- [ ] Edit `WIN_MULTIPLIER` (the only place the odds live) in `math/games/dice_magic/game_config.py`, then tune weights in
      `math/games/dice_magic/run.py` to the new RTP.
- [ ] Hit-rate and variety: more rounds so the max win does not repeat (23 of 5,000 today), inside the size/memory
      limit (books ~20 MB each; Render free tier memory is tight).
- [ ] Decimals: payouts in the lookup table have at most 2 decimals; payouts stay whole hundredths.
- [ ] Re-run the section 5 critical tests on the new numbers (RTP band, std dev, max win, tail classes).
- [ ] `pnpm math:rounds` then `pnpm math:books` (run `pnpm math:setup` once first); commit the regenerated
      `server/data` once, not per experiment: experiment with the output in a scratch folder first.
- [ ] Update everything that pins the numbers, and re-run it all:
  - [ ] `src/constants/rules.ts` and `server/src/rules.test.ts` (WIN_PAYOUTS, RTP_PERCENT, MAX_WIN_MULTIPLIER)
  - [ ] game info text and diagrams ([GameInfoModal.tsx](../src/components/game-info/GameInfoModal.tsx)) and the tutorial
  - [ ] e2e specs that assert amounts (`e2e/replay.spec.ts`: 5.00x, 7.00x, 50.00x; `e2e/force-bonus.spec.ts`)
  - [ ] `docs/DICE-MAGIC-SPEC.md`, `docs/ARCHITECTURE.md`, `docs/BUILD-PLAN.md` where they quote the odds
  - [ ] multiplayer: `server/data/odds.json` is written by the same run and the multiplayer server reads it
- [ ] Record the final numbers here and mark them **frozen**.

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

1. Section 1 mock/code fixes (`ERR_VAL`, full authenticate config) so everything after is tested against the real shape. **Done.**
2. 2.1 + 2.2 + 2.3 (rgs_url, bet levels, currency): the biggest rewrites; touch money handling everywhere.
3. **5.0 Revise RTP and payout multipliers.** Independent of the client work above, so it can run beside step 2 or
   straight after it. It must come before autoplay, game info, social wording, replay audit and e2e, which all quote or
   assert the numbers.
4. 2.5 fonts and bundle, 3.1 viewport/zoom, 3.2 spacebar, then autoplay/turbo.
5. 3.4 social mode text, then 3.3 game info re-check.
6. 4 replay audit, rest of 5 math audit (on the frozen numbers).
7. 7 self-check prompt, e2e, then Studio upload.
