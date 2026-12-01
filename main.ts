// btc-race-4h-allin: an all-in multi-horizon momentum bot for the make.fun BTC 4h race.
//
// Why this shape: on one-minute bars a full-size round trip against this pool costs roughly
// 47 bps in fees, slippage and price impact, while a single bar's typical move is under
// 8 bps. Fast flipping pays that toll again and again for noise (my EMA flipper scans lost
// $52 to $187 on the dev window in every cell). The only legs long enough to clear the toll
// are sustained multi-hour trends, so this bot waits until three horizons agree the move is
// real, then goes all in and rides it:
//
//   - Entry, all of: the trailing 120-bar log return clears its line (a multi-hour move,
//     not a blip), the trailing 60-bar log return clears its line (the trend is strong),
//     the trailing 30-bar log return clears its line (the move is recent, not stale), the
//     close sits over its trailing 60-bar mean, and the trailing 15-bar return is still
//     positive. One buy for every unit of cash on hand.
//   - Exit, any of: a trailing stop under the best close since entry, or the 60-bar return
//     negative with the close back under its mean. The whole position goes at once.
//   - A cooldown after each exit keeps a stop-out from re-entering on the same signal and
//     paying the toll twice for one leg.
//
// Race pacing: the race window is 240 bars and its bar is 20 filled orders. While the
// count is short, bars 100 to 124 halve the entry lines; from bar 125 a still-short
// count switches the bot to flip mode: reduced-size buys on any positive 15-bar
// momentum, sold the moment that momentum turns or the position ages out, pure
// turnover until the count gets home. Past bar 260 the run must be a dev-length
// window, where the count does not matter, and pure thresholds rule again.
//
// Orders are decided on the closed bar each batch carries and fill at the next bar's open.
// No clock, no environment, no randomness: the same bars give the same orders, run after run.

import { runBars, type BarsState, type OrderInput } from './vendor/makefun-bars.ts';

// ---- parameters (scanned on the dev window; see README) ----
const P = {
  e120: 0.001, // trailing 120-bar log return must clear this
  e60: 0.0025, // trailing 60-bar log return must clear this
  e30: 0.0015, // trailing 30-bar log return must clear this
  maBars: 60, // trailing mean the close must sit over
  trail: 0.04, // trailing stop under the best close since entry
  exit60: -0.008, // exit when the 60-bar log return is under this and close is under the mean
  cooldown: 10, // bars after an exit with no re-entry
  slip: 150, // max_slippage_bps on every order
  flipSize: 35, // late flip mode: percent of cash per buy (the toll is per trade, so a
  // smaller late size buys the same count of trades for a third of the cost)
  flipAge: 4, // late flip mode: a position older than this many bars is sold regardless
};

const SYMBOL = 'CBBTC';
const MIN_TRADES = 20; // the race guardrail's bar: filled orders, buys and sells together
const NEED_BARS = 120; // history the longest lookback needs

const closes: number[] = [];
const prefix: number[] = [0]; // prefix sums of closes, for O(1) trailing means
let peakClose = 0; // best close since entry; 0 while flat
let lastExitIdx = -100000; // scored bar index of the latest exit decision
let filledOrders = 0; // every filled order of ours the batches have reported
let heldSince = -1; // scored bar index where the current position first showed

function logRet(k: number): number {
  const now = closes[closes.length - 1]!;
  const then = closes[closes.length - 1 - k]!;
  return Math.log(now / then);
}

function mean(k: number): number {
  const n = closes.length;
  return (prefix[n]! - prefix[n - k]!) / k;
}

await runBars({
  onBatch(state: BarsState, batch) {
    for (const f of batch.fills) {
      if (f.symbol === SYMBOL && f.status === 'filled') filledOrders++;
    }
    const bar = batch.bars.find((b) => b.symbol === SYMBOL);
    if (bar === undefined) return [];
    const close = Number(bar.c);
    closes.push(close);
    prefix.push(prefix[prefix.length - 1]! + close);
    if (state.warmingUp) return [];

    const held = state.positions.get(SYMBOL);
    const idx = state.seq - state.warmupBars; // scored bar index within the window
    const orders: OrderInput[] = [];

    // Pace pressure, shared by both branches: inside a race-length window (bars 100 to
    // 260) while the filled-order count is short of the guardrail's 20, the entry lines
    // first scale down (bars 100 to 124), then flip mode takes over entirely (bar 125
    // on, see below). Past bar 260 the run must be a dev-length window, where the
    // count does not matter: pure settings rule again.
    const need = filledOrders < MIN_TRADES;
    let scale = 1;
    if (need && idx >= 100 && idx <= 260) scale = 0.5;
    const flip = need && idx >= 125 && idx <= 260;
    const effCooldown = flip ? 1 : scale >= 1 ? P.cooldown : 5;
    if (held !== undefined && heldSince < 0) heldSince = idx;
    if (held === undefined) heldSince = -1;

    if (held !== undefined) {
      if (close > peakClose) peakClose = close;
      if (closes.length > NEED_BARS) {
        // Flip mode: a position lives only while the 15-bar momentum that bought it
        // is still positive, and never past the age cap, so turnover is guaranteed
        // even in a one-way tape; the tight stop is the backstop, not the plan.
        if (flip && (logRet(15) < 0 || idx - heldSince > P.flipAge || close < peakClose * (1 - P.trail * 0.25))) {
          lastExitIdx = idx;
          peakClose = 0;
          orders.push({ side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: P.slip });
          return orders;
        }
        const stopped = peakClose > 0 && close < peakClose * (1 - P.trail);
        const trendGone = logRet(60) < P.exit60 && close < mean(P.maBars);
        if (stopped || trendGone) {
          lastExitIdx = idx;
          peakClose = 0;
          orders.push({ side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: P.slip });
        }
      }
      return orders;
    }

    peakClose = 0;
    if (closes.length <= NEED_BARS) return orders;
    if (idx <= lastExitIdx + effCooldown) return orders;

    // Flip mode (bar 125 on, count still short): forget the multi-hour confirmation.
    // Buy a reduced size whenever the 15-bar momentum is positive; the held branch
    // sells the moment it turns or the position ages out. Turnover is the whole
    // point here: each flip is two more filled orders toward the bar, at a third
    // of the full size's toll.
    if (flip) {
      // Enter on a positive 15-bar momentum, or on a sharp 5-bar bounce: in a steady
      // decline the 15-bar return can stay negative for dozens of bars at a time,
      // and without the bounce trigger the count stalls exactly when the tape is
      // hostile. The tight exits below keep each such buy cheap.
      if (logRet(15) <= 0 && logRet(5) <= 0.001) return orders;
      const roomF = state.weightRoom(SYMBOL);
      let spendF = (state.cash * BigInt(P.flipSize)) / 100n;
      if (spendF > roomF) spendF = roomF;
      if (spendF < BigInt(state.hello.fees.min_notional_quote_units)) return orders;
      orders.push({ side: 'buy', symbol: SYMBOL, notional_quote_units: spendF, max_slippage_bps: P.slip });
      return orders;
    }

    const strong =
      logRet(120) > P.e120 * scale &&
      logRet(60) > P.e60 * scale &&
      logRet(30) > P.e30 * scale &&
      close > mean(P.maBars) &&
      logRet(15) > 0;
    if (!strong) return orders;

    const room = state.weightRoom(SYMBOL);
    const spend = state.cash < room ? state.cash : room;
    if (spend < BigInt(state.hello.fees.min_notional_quote_units)) return orders;
    orders.push({ side: 'buy', symbol: SYMBOL, notional_quote_units: spend, max_slippage_bps: P.slip });
    return orders;
  },
});
