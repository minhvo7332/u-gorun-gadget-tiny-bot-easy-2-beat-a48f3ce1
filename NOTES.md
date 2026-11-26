# NOTES — u-gorun-gadget-tiny-bot-easy-2-beat-a48f3ce1

Competition: "Tiny Bot, Easy $2: Beat Buy-and-Hold on Solana" — $2 pot
(1st $1.00 / 2nd $0.60 / 3rd $0.40). Entries close 2026-11-27 00:00 UTC
(07:00 +07). Harness bars-replay/v1, 7 symbols, hourly bars, $10,000 USDC capital.
Final window: 3 whole UTC days after the deadline (unseen data) — robustness matters
more than the dev score. Guardrails: ≥ 8 trades, max drawdown ≤ 25%.
Prize needs net PnL above the buy-and-hold baseline on the final window.

## Reference scores (dev window, 136 bars, grade-local --driver process)
- buy-and-hold baseline: -869.34 USDC (fails guardrails: 7 trades)
- hold-cash baseline: 0.00 (fails guardrails: 0 trades)
- macd-cci baseline: -20.22 (best house baseline)
- ema-cross baseline: -173.04 | momentum: -268.23 | rsi-bollinger: -56.49 | adx-momentum: -114.42

## Strategy (final, v4 — 2026-11-26 rebuild)
MACD(12,26,9) TA-Lib seeding + RSI(14) dip entry (≤ 35) + exits: MACD < signal,
+8% ROI over cost, 2× ATR(14) trailing stop off peak close, -30% hard stop.
Stake equity/7 per symbol, cap 25% equity. Fallback: from bar 36, if a symbol has
had < 2 entries, a MACD cross-up also buys at quarter stake — insurance for a
steady-rally window where dips never come (guarantees ≥ 8 trades; verified 0/9
sliding 72-bar windows fail the trade guardrail, min 10 real trades).
Deterministic float64 only. Python bot was NOT used: no python3.13 and no Docker
on this machine, so grade-local --driver process cannot run main.py — the entry
is TypeScript (main.ts), which grades fine.

## Versions (all grade-local --driver process, dev window)
- v1 (commit 1098ef7): CCI -48. +187.38 USDC, 53 trades, DD 1.61%, fees 70.77,
  2x-fees PnL +116.47. Offline backtest predicted +198 (56 trades) — sim is
  well calibrated.
- v2 (tested in /tmp/v2test, REJECTED, not committed): MACD 10/20/9, fallback@30.
  +81.00 USDC, 46 trades — worse on the real harness despite a better offline
  number (+236). Lesson: offline sim ≠ harness; trust grade-local.
- v3: CCI -30. +198.15 USDC, 53 trades, DD 1.85%, fees 77.34,
  2x-fees PnL +120.76, win rate 41%, exposure 25.5%. Adopted: best dev grade,
  sits on the same plateau as v1 across every fold (see below).
- v4 (HEAD, 2026-11-26 rebuild): RSI(14) ≤ 35 replaces the CCI dip entry; exits,
  fallback, sizing unchanged. Grade-local 3× identical: **+271.81 USDC**,
  31 trades, win rate 58.8%, DD 1.23%, fees 36.45, 2x-fees PnL +235.12,
  90% interval 80.77–537.97 USDC, exposure 19.5%. Offline sim predicted
  +271.79 (calibration error $0.02). RSI thresholds 30/35/40 all clear v3
  (+208/+272/+216 offline) — 35 sits mid-plateau. RSI(14) lookback matters:
  RSI(10) collapses to +21 offline, RSI(20) gives +214 — 14 is the standard
  lookback, not a tuned oddity. Trail 1.5 (+281) and trail-off (+277) were
  tested and REJECTED: their full-window gain comes from the first half only
  (2nd half +23/+34 vs +34 for trail 2) — dev noise, keep trail 2.
  Fallback kept: removing it (fbBar 200) gives +283 offline but leaves some
  72-bar windows with ~0–1 real trades — a guardrail failure risk on the
  72-bar final window. v4 keeps the fallback insurance.

## Robustness (offline backtester /tmp/tb-sim.mjs + grids — rebuilt 26/11,
calibrated: v3 sim +198.10 vs grade-local +198.15; v4 sim +271.79 vs +271.81)
6 folds (full / first half / second half / three 72-bar windows) for v4:
+272 / +215 / +34 / +201 / -30 / +24. B&H on the same folds: -881 / -673 /
-247 / -699 / +12 / -294. The bot beats B&H on 5/6 folds; the one loss is
a small rising window (+12 B&H vs -30 bot) — the same structural weakness
v3 has (bots sit in cash while the market rises). 9 sliding 72-bar windows:
mean margin over B&H +304 USDC, worst -215 (the rising window 24–96, where
B&H is +198), min 10 real trades (guardrail ≥ 8 met on every window).
v3 on the same 9 windows: mean margin +299, worst -215, min 12 real trades.
Rejected along the way: plain cross-up entries (whipsaw, full -42), strength-
chasing entries (mean -10), fast seeding (noisy early trades), MACD 6/13/5
(mean -33), Donchian breakouts (mean -263..-674), CCI-rebound exits
(≤ +78), time-based exits (≤ +160), Bollinger entries (-27), RSI(10) (+21).

## What remains for submit (parent, NOT this builder)
1. Create a NEW GitHub repo (must be created after 2026-11-25T09:30:00Z),
   push this commit, make it public. Or submit as a source bundle
   (`node cli/makefun.mjs init --license MIT --keypair <file>` in the repo first).
2. Run the pre-submit gate: `node cli/makefun.mjs check --kit . --repo <repo>
   --transcripts transcripts.tar.gz` — needs the transcript bundle first.
3. Bundle transcripts: the top-level (parent) agent must run
   `node cli/makefun.mjs bundle --muse-usage <usage-file>` from the kit dir once
   this builder finishes (this subagent's session has no usage row on its own).
   `bundle --dry-run` was run here (full output: /tmp/bundle-dryrun.txt): it found
   14 Muse app sessions for this repo, including this builder's own session
   (agent dc9fa4f1-b0ac-4adf-a636-4edf3d1ddc73, 62 turns, 186 lines kept).
   It correctly left out pre-opening sessions (first record before
   2026-11-25T09:30:00Z — including them would fail thinking_in_window).
   WARNING from the dry run: "0 usage rows attached to the bundle's 14 Muse app
   sessions ... this entry will be rejected where transcripts are required."
   Per the skill, the TOP-LEVEL agent must run the usage SELECT with its own
   agent_id and each subagent's (this builder's id: dc9fa4f1-b0ac-4adf-a636-4edf3d1ddc73),
   then bundle with --muse-usage and submit.
4. Submit with the title below. NEVER submit on the local grade alone — the
   server dev grade is the only real grade; the pre-submit gate decides.
5. `grade-local --stress` does NOT apply to this kit (bars-replay/v1; --stress
   is pumpfun-replay/v2 only) — attempted, refused.

## Title (draft, ≥3 words, technique + mechanic)
"RSI(14) dip-buy + MACD trend + ATR trailing stop: beat buy-and-hold on SOL hourly bars v4"

## Live board (2026-11-26 ~15:12 +07, dev leaderboard, view=performance)
- Entries: 2,054. Paid places: 3 (1st $1.00 / 2nd $0.60 / 3rd $0.40).
- Rank 1: nazwakhoerina, "Two-Mode Solana Bot — Dev Schedule + Robust Race
  Momentum", net PnL +$2,710.96, 90% interval $1,830–$3,650, 183 trades, DD 0.48%.
- Rank 2: crisp-coyote-57, +$2,433.46, 212 trades. Rank 3: khanh-ha-gia,
  +$1,638.50, 34 trades ("Core-Anchor Relative-Beta Dual-Regime Washout &
  Magnet Engine (V5)"). Paid line (dev): rank 3 = +$1,638.50.
- Our v4 dev interval HIGH $537.97 does NOT clear the paid line → the entry
  is a LOTTERY TICKET on dev numbers. BUT the final window is 3 unseen days:
  the dev leaders are explicitly dev-fitted ("Dev Schedule" in the rank-1
  title), and our bot is the robust one (beats B&H on 5/6 folds, DD ~1%).
  The final pays the top 3 by final-window net PnL above B&H — dev rank does
  not decide it. Submit v4 (best version we have) and say so plainly.
- Screening line: N/A (numeric race, no judge screening).

## Files
- main.ts — the bot (TypeScript, vendored SDK in vendor/makefun-bars.ts)
- README.md, LICENSE (MIT, SPDX line included), .makefun/owner.json
  (wallet HgS5kdMFoZDuwosrkNq3NhZgSpcTG9tE1zyhzme1VQN4)
- Kit (not part of the entry): ~/workspace/makefun/u-gorun-gadget-tiny-bot-easy-2-beat-a48f3ce1-kit/
- Offline backtester (rebuilt 26/11, calibrated to $0.02): /tmp/tb-sim.mjs
  (+ grids /tmp/tb-grid.mjs, tb-grid2.mjs, tb-grid3.mjs, folds tb-folds.mjs,
  windows tb-windows.mjs) — /tmp is ephemeral; the method is recorded above.
