# Strategy

## The game

The bot starts with 1 BTC of paper money and answers one 15-minute candle at a
time for ETH, SOL and RAY, each quoted in BTC. Every trade costs 0.3% and must be
at least 20% of total holdings; orders fill at the next candle's open. The score
is `final BTC × (1 − worst drawdown)`, so a trade has to earn more than its fee
*and* more than the drawdown it risks. There is no shorting: holding BTC is the
only defensive stance.

## What the data said

On the practice window (2026-12-01–2026-12-04, 288 steps):

- Buy-and-hold of one asset gained 7–10%, but the first half of the window was
  flat-to-down and the rally came in the second half.
- A single 15-minute candle moves only ~0.14–0.27% at the median — less than the
  0.3% one-way fee. Trading every candle bleeds: the house momentum baseline
  (buy every up candle, sell every down candle) makes 440 trades and scores
  0.62089.
- One-candle returns are slightly mean-reverting (lag-1 autocorrelation about
  −0.13), so there is no edge in fading or chasing single candles. The edge is
  in the multi-hour trend.

## The rules

Per asset, the bot tracks a fast EMA (12 candles, 3 hours) and a slow EMA
(16 candles, 4 hours) of the close:

1. **Enter.** When the fast EMA clears the slow EMA by 0.2% and the bot holds
   none of that asset, buy **40%** of total holdings.
2. **Pyramid once.** While the trend is still up, if the close is 0.5% above
   the last buy's price, buy another **20%** (at most two buys per asset per
   trend).
3. **Exit.** When the fast EMA crosses back below the slow EMA, sell **100%**
   of the position.
4. **Otherwise hold.** In a downtrend or chop the bot sits in BTC.

The bot keeps a shadow ledger of its own balances (BTC, quantities, pending
orders) using the replay's exact integer arithmetic, so buys are sized on true
total holdings and it never issues a buy it cannot afford or a sell of nothing
it holds. Pending orders are settled when the asset's next line arrives (fills
happen at that candle's open); an order whose asset has no candle at the next
step is dropped as rejected, exactly as the replay does.

## Why these parameters

They were picked on the practice window and then checked for robustness, not
just for the best practice score:

- Practice score **1.03822** (final 1.05785 BTC, worst drawdown 1.86%,
  6 trades), vs 1.00000 for holding and 0.62089 for candle momentum.
- The same rules score 0.982 in the flat first half and 1.043 in the rallying
  second half — they lose little when there is no trend and catch most of it
  when there is one.
- On a mirrored copy of the window (every trend inverted, same volatility) the
  bot makes **no trades at all** and scores 1.00000: it does not chase a
  falling market.
- Neighbouring parameters (threshold 0.003–0.004, pyramid gap 1%, third buy)
  all score lower, so this is a broad optimum, not a sharp peak fitted to one
  window. Slower EMAs (12/24) score a touch higher on practice (1.04064) but
  lose 12% on the mirrored window, so they were rejected.

## Determinism

No randomness, no wall clock, no network, no input besides the candle lines.
EMAs are float64 with a fixed update order; balances are BigInt. Two runs on
the same candles produce byte-identical decisions (`grade-local` reproduces
the run byte for byte).
