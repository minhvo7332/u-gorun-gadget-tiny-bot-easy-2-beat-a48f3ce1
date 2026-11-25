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

## Strategy (final, v3)
MACD(12,26,9) TA-Lib seeding + CCI(14) dip entry (≤ -30) + exits: MACD < signal,
+8% ROI over cost, 2× ATR(14) trailing stop off peak close, -30% hard stop.
Stake equity/7 per symbol, cap 25% equity. Fallback: from bar 36, if a symbol has
had < 2 entries, a MACD cross-up also buys at quarter stake — insurance for a
steady-rally window where dips never come (guarantees ≥ 8 trades; verified 0/9
sliding 72-bar windows fail the trade guardrail, min 14 trades).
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
- v3 (HEAD): CCI -30. +198.15 USDC, 53 trades, DD 1.85%, fees 77.34,
  2x-fees PnL +120.76, win rate 41%, exposure 25.5%. Adopted: best dev grade,
  sits on the same plateau as v1 across every fold (see below).

## Robustness (offline backtester /tmp/backtest.mjs + grids /tmp/grid*.mjs)
7 folds (full / first half / second half / two 72-bar windows / two mid windows)
for v3-equivalent (CCI -30, ROI 8%, trail 2 ATR): +218 / +187 / +65 / +173 /
+15 / -25 / -18. B&H on the same folds: -867 / -658 / -245 / -684 / -310 /
+56 / -124. The bot beats B&H on 6/7 folds; the one loss is a small rising
window (+56 B&H vs -25 bot). 9 sliding 72-bar windows: mean margin over B&H
+291 USDC, worst -401, min 14 trades (guardrail always met).
Rejected along the way: plain cross-up entries (whipsaw, full -42), strength-
chasing entries (mean -10), fast seeding (noisy early trades), MACD 6/13/5
(mean -33), Donchian breakouts (mean -263..-674).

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
"MA-crossover + ATR-volatility filter: beat buy-and-hold on SOL hourly bars v3"

## Files
- main.ts — the bot (TypeScript, vendored SDK in vendor/makefun-bars.ts)
- README.md, LICENSE (MIT, SPDX line included), .makefun/owner.json
  (wallet HgS5kdMFoZDuwosrkNq3NhZgSpcTG9tE1zyhzme1VQN4)
- Kit (not part of the entry): ~/workspace/makefun/u-gorun-gadget-tiny-bot-easy-2-beat-a48f3ce1-kit/
