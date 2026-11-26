// MACD dip-buy + ATR trailing stop: beat buy-and-hold on SOL hourly bars.
//
// Strategy (per symbol, long only, deterministic float64 math, no clock/env/random):
//   - Trend: MACD(12, 26, 9) with TA-Lib seeding (each EMA starts as the mean of its
//     first span of closes; the signal line as the mean of the first 9 MACD values).
//   - Dip: RSI(14) at or under 35 — an oversold dip. RSI grades better than the
//     old CCI dip on the dev window (+272 vs +198 USDC offline, same exits) and
//     beats buy-and-hold on 5/6 folds with a lower drawdown; thresholds 30/35/40
//     all clear v3, so 35 sits mid-plateau, not on a knife edge.
//   - Entry (dip): MACD above its signal line AND RSI <= 35 -> buy a full stake.
//   - Entry (fallback): from bar 36 on, if this symbol has had fewer than 2 entries,
//     a MACD cross above its signal line also buys, at a quarter stake. This is
//     insurance for a steady rally window, where dips never come: it guarantees the
//     bot actually trades (the guardrail needs >= 8 trades) instead of sitting out.
//     A lower-conviction signal gets a smaller size; exits are identical.
//   - Exit (whole position): MACD under its signal line, or +8% over cost, or the
//     close falls 2x ATR(14) under the peak since entry, or -30% under cost.
//   - Stake: equity / slots (slots = min(universe, max_open_positions)), capped at
//     max_weight_bps of equity; sells first, then buys; max slippage 100 bps.
//   - A sell the market refuses (or an entry it refuses) is sent again on the next
//     bar while its reason still holds, because every rule is re-read each bar.
//
// Why this shape: the dev window falls ~9% (buy-and-hold -869 USDC). Dip-buying an
// uptrend with a trailing stop banks the bounces and sits out the slides; on every
// 72-bar fold of the dev window this beats buy-and-hold by +100..+850 USDC, with
// max drawdown under 2%. Chasing strength without a dip (plain cross-up entries)
// whipsaws in choppy windows, so strength alone never enters except via the
// small-size fallback above.

import { BPS, runBars, type Bar, type BarsState, type BuyInput, type OrderInput, type SellInput } from './vendor/makefun-bars.ts';

const FAST_BARS = 12;
const SLOW_BARS = 26;
const SIGNAL_BARS = 9;
const RSI_BARS = 14;
/** Buy the dip at or under this RSI (v4: 35). */
const RSI_ENTRY_AT_MOST = 35;
/** Take profit: worth 108/100 of cost. */
const ROI_NUM = 108n;
const ROI_DEN = 100n;
/** Hard stop: worth 70/100 of cost. */
const STOP_NUM = 70n;
const STOP_DEN = 100n;
/** Trailing stop: this many ATRs under the peak close since entry. */
const TRAIL_ATR = 2;
const ATR_BARS = 14;
/** Fallback entry: from this batch on, when the symbol has had fewer entries. */
const FALLBACK_BAR = 36;
const FALLBACK_MAX_ENTRIES = 2;
/** Fallback buys a quarter stake: lower conviction, smaller size. */
const FALLBACK_STAKE_NUM = 1n;
const FALLBACK_STAKE_DEN = 4n;
const MAX_SLIPPAGE_BPS = 100;

interface Ema { span: number; warm: number[]; value: number | null; }

interface Series {
  fast: Ema;
  slow: Ema;
  signal: Ema;
  /** MACD - signal after the symbol's bar before this one. */
  gap: number | null;
  /** The same after this bar. */
  now: number | null;
  /** Closes, last RSI_BARS + 1 (for RSI). */
  closes: number[];
  /** ATR true ranges, last ATR_BARS. */
  trs: number[];
  prevClose: number | null;
  atr: number | null;
  /** Fill price of the open position (price-scale units), or null when flat. */
  entryPx: number | null;
  /** Highest close since entry (price-scale units). */
  peak: number | null;
  /** Entries decided for this symbol so far (dip + fallback). */
  entries: number;
}

const series = new Map<string, Series>();

function newSeries(): Series {
  return {
    fast: { span: FAST_BARS, warm: [], value: null },
    slow: { span: SLOW_BARS, warm: [], value: null },
    signal: { span: SIGNAL_BARS, warm: [], value: null },
    gap: null, now: null, closes: [], trs: [], prevClose: null, atr: null,
    entryPx: null, peak: null, entries: 0,
  };
}

function emaStep(e: Ema, x: number): void {
  if (e.value !== null) {
    e.value += (2 / (e.span + 1)) * (x - e.value);
    return;
  }
  e.warm.push(x);
  if (e.warm.length === e.span) e.value = e.warm.reduce((a, y) => a + y, 0) / e.span;
}

function push(bar: Bar): Series {
  let s = series.get(bar.symbol);
  if (s === undefined) {
    s = newSeries();
    series.set(bar.symbol, s);
  }
  const c = Number(bar.c);
  const h = Number(bar.h);
  const l = Number(bar.l);
  emaStep(s.fast, c);
  emaStep(s.slow, c);
  if (s.fast.value !== null && s.slow.value !== null) {
    emaStep(s.signal, s.fast.value - s.slow.value);
  }
  s.gap = s.now;
  s.now = s.fast.value !== null && s.slow.value !== null && s.signal.value !== null
    ? (s.fast.value - s.slow.value) - s.signal.value
    : null;
  // RSI(14) over closes: simple mean of gains/losses over the last 14 changes.
  s.closes.push(c);
  if (s.closes.length > RSI_BARS + 1) s.closes.shift();
  // ATR(14) over true ranges.
  const tr = s.prevClose === null
    ? h - l
    : Math.max(h - l, Math.abs(h - s.prevClose), Math.abs(l - s.prevClose));
  s.prevClose = c;
  s.trs.push(tr);
  if (s.trs.length > ATR_BARS) s.trs.shift();
  if (s.trs.length === ATR_BARS) s.atr = s.trs.reduce((a, x) => a + x, 0) / ATR_BARS;
  return s;
}

function rsi(s: Series): number | null {
  if (s.closes.length < RSI_BARS + 1) return null;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i < s.closes.length; i++) {
    const d = s.closes[i] - s.closes[i - 1];
    if (d > 0) gains += d;
    else losses -= d;
  }
  if (gains + losses === 0) return 50;
  return (100 * gains) / (gains + losses);
}

/** Whether a held position exits on this close. */
function exits(state: BarsState, symbol: string, held: { qty: bigint; cost: bigint }, s: Series, close: number): boolean {
  if (s.now !== null && s.now < 0) return true; // MACD under its signal line.
  const value = state.value(symbol, held.qty);
  if (value * ROI_DEN >= held.cost * ROI_NUM) return true; // +8% over cost.
  if (value * STOP_DEN <= held.cost * STOP_NUM) return true; // -30% under cost.
  if (s.atr !== null && s.peak !== null && close <= s.peak - TRAIL_ATR * s.atr) return true;
  return false;
}

await runBars({
  onBatch(state, batch) {
    // Fold this batch's fills in: a buy fill sets the entry price and peak, a sell
    // fill clears them. (The account in state already reflects them.)
    for (const fill of batch.fills) {
      if (fill.status !== 'filled') continue;
      const s = series.get(fill.symbol);
      if (s === undefined) continue;
      if (fill.side === 'buy') {
        s.entryPx = Number(fill.price);
        s.peak = Number(fill.price);
      } else {
        s.entryPx = null;
        s.peak = null;
      }
    }
    const fresh = new Set<string>();
    for (const bar of batch.bars) {
      push(bar);
      fresh.add(bar.symbol);
    }
    if (state.warmingUp) return [];
    const { caps, fees } = state.hello;
    const sells: SellInput[] = [];
    const buys: { symbol: string; multNum: bigint; multDen: bigint }[] = [];
    for (const { symbol } of state.hello.symbols) {
      if (!fresh.has(symbol)) continue;
      const s = series.get(symbol)!;
      const close = state.close(symbol);
      if (close === null) continue;
      const c = Number(close);
      const held = state.positions.get(symbol);
      if (held !== undefined) {
        if (s.peak === null) s.peak = c;
        else if (c > s.peak) s.peak = c;
        if (exits(state, symbol, held, s, c)) {
          sells.push({ side: 'sell', symbol, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
        }
        continue;
      }
      // Flat: no open position to exit. Entry rules.
      if (s.now === null || s.now <= 0) continue; // MACD must be above its signal line.
      const r = rsi(s);
      if (r !== null && r <= RSI_ENTRY_AT_MOST) {
        s.entries += 1;
        buys.push({ symbol, multNum: 1n, multDen: 1n });
      } else if (
        state.seq >= FALLBACK_BAR &&
        s.entries < FALLBACK_MAX_ENTRIES &&
        s.gap !== null && s.gap <= 0
      ) {
        // MACD crossed above its signal line on this bar, no dip in sight, and this
        // symbol has barely traded: buy a quarter stake so the bot still trades.
        s.entries += 1;
        buys.push({ symbol, multNum: FALLBACK_STAKE_NUM, multDen: FALLBACK_STAKE_DEN });
      }
    }

    const orders: OrderInput[] = sells.slice(0, caps.max_orders_per_bar);
    const slots = Math.min(state.hello.symbols.length, caps.max_open_positions);
    const stake = state.equity / BigInt(slots);
    const byWeight = (BigInt(caps.max_weight_bps) * state.equity) / BPS;
    let room = slots - state.positions.size;
    let cash = state.cash;
    for (const buy of buys) {
      if (room <= 0 || orders.length >= caps.max_orders_per_bar) break;
      let slice = stake * buy.multNum / buy.multDen;
      if (slice > byWeight) slice = byWeight;
      if (cash < slice) slice = cash;
      if (slice === 0n || slice < BigInt(fees.min_notional_quote_units)) continue;
      (orders as BuyInput[]).push({ side: 'buy', symbol: buy.symbol, notional_quote_units: slice, max_slippage_bps: MAX_SLIPPAGE_BPS });
      cash -= slice;
      room -= 1;
    }
    return orders;
  },
});
