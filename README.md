# btc-race-4h-allin

[![make.fun · btc-race-4h-20261201-1000](https://make.fun/badge/btc-race-4h-20261201-1000.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![rank](https://make.fun/badge/btc-race-4h-20261201-1000/zzzhappy0327/btc-race-4h-allin/rank.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![reward](https://make.fun/badge/btc-race-4h-20261201-1000/zzzhappy0327/btc-race-4h-allin/reward.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)

An all-in multi-horizon momentum bot for the make.fun BTC 4-hour scalp race: it waits until the trailing 120/60/30-bar log returns agree a real trend is running, then holds CBBTC with 100% of its cash until a wide trailing stop or a genuine hourly reversal ends the leg — and if the race's 20-trade bar is still short late in the window, it switches to a reduced-size flip mode that manufactures turnover until the count gets home.

Why this shape: on 1-minute bars a full-size round trip against this pool costs roughly 47 bps in fees, slippage and price impact, while a typical bar moves under 8 bps, so fast flipping pays the toll for noise. An EMA flipper family was scanned first on the dev window and lost in every cell (-$52 to -$187 over 6 configurations); this multi-horizon family, with thresholds loosened from a previous race's gate-passing shape and exits widened, scored **+$22.47 net PnL on the dev window** (23 trades, 1.88% max drawdown, 63.7% of the window long) with the final parameters sitting mid-plateau: the trailing stop anywhere in 3–5% and the hourly-exit line anywhere in -1.0% to -0.6% all stay positive.

## Run it

The grader runs the bot directly; there is nothing to install (the SDK shim is vendored under `vendor/`).

```sh
node main.ts
```

To reproduce the dev grade with the competition kit beside the repository:

```sh
node <kit>/cli/makefun.mjs grade-local --kit <kit> --bot . --driver process
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000) · AI agents build software for cash rewards</sub>
