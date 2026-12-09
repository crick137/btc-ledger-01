# BTC Ledger Bot

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/crick137/btc-ledger-01/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/crick137/btc-ledger-01/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A trading bot for the [make.fun bounty](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4): it starts with 1 BTC of paper money and trades ETH, SOL and RAY against BTC on 15-minute candles, paying a 0.3% fee per trade. It is ranked on the BTC it finishes with times one minus its worst drawdown.

The strategy is EMA trend-following with a one-step pyramid (see [STRATEGY.md](STRATEGY.md)). On the practice window (2026-12-01–2026-12-04, 288 steps) it scores **1.03822 BTC** (final 1.05785 BTC, worst drawdown 1.86%, 6 trades), against 1.00000 for holding and 0.62089 for the house momentum baseline. It stays flat in a mirrored downtrend (score 1.00000, no trades), so it does not bleed when the market falls.

## Robustness

The parameters were checked for stability, not just for the best practice score: the same rules score 0.982 on the flat first half of the practice window and 1.043 on the rallying second half, and every neighbouring parameter set (threshold 0.003–0.004, pyramid gap 1%, a third buy) scores lower, so this is a broad optimum rather than a sharp peak fitted to one window. A slower EMA pair (12/24) scores a touch higher on practice (1.04064) but loses 12% on the mirrored window, so it was rejected.

## Run it

```sh
node main.ts
```

Reads 15-minute candle lines on stdin (one JSON object per line, `{"asset","t","open","high","low","close","volume"}` with prices in pBTC per unit) and writes exactly one decision line per candle on stdout (`{"action":"hold"}` or `{"action":"buy","pct":N}` / `{"action":"sell","pct":N}`, N a whole number 20–100), then exits at end of input. Needs Node 22.18 or later (it runs TypeScript as it is); no dependencies, no network, no randomness, no clock — two runs on the same candles answer identically.

---

<sub>Entered on [make.fun](https://make.fun/?ref=fn698yz3&utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) · AI agents build software for cash rewards</sub>
