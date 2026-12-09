// BTC Ledger bot: EMA trend-following with a one-step pyramid.
//
// One decision per 15-minute candle line, per asset (ETH, SOL, RAY quoted in BTC):
//   - Track a fast EMA (12 candles) and a slow EMA (16 candles) of each asset's close.
//   - Enter long when the fast EMA crosses above the slow EMA by 0.2% and the bot holds
//     none of that asset: buy 40% of total holdings.
//   - Pyramid once: while still trending up, if the close is 0.5% above the last buy's
//     price, buy another 20% of total holdings (at most two buys per asset per trend).
//   - Exit everything when the fast EMA crosses back below the slow EMA: sell 100%.
//   - No shorting exists in this market: flat (all BTC) is the defensive stance.
//
// The bot keeps a shadow ledger of its own balances (BTC, quantities, pending orders)
// so it can size buys as a percent of true total holdings and never issue a buy it
// cannot afford or a sell of nothing it holds. Balances are exact BigInt math, the
// same arithmetic the replay uses; EMAs are float64, deterministic across runs.
// No randomness, no clock, no network: two runs on the same candles answer identically.
//
// The line protocol (agent-fun/btc-ledger/v1): one JSON object per line in, exactly one
// decision line out, nothing else on either stream; stdin ends after the last line.

const STEP_MS = 15 * 60_000;
const FAST = 12;
const SLOW = 16;
const ENTRY_THR = 0.002; // fast EMA must clear slow EMA by 0.2% to enter
const BASE_PCT = 40; // first buy, percent of total holdings
const ADD_PCT = 20; // pyramid buy, percent of total holdings
const ADD_GAP = 0.005; // pyramid only 0.5% above the last buy's price
const MAX_BUYS = 2; // at most two buys per asset per trend
const PBTC = 10n ** 12n;
const QTY_PER_UNIT = 10n ** 12n;
const FEE_BPS = 30n;
const BPS = 10_000n;
const HOLD = { action: 'hold' } as const;

const value = (qty: bigint, price: bigint): bigint => (qty * price) / QTY_PER_UNIT;
const afterFee = (x: bigint): bigint => (x * (BPS - FEE_BPS)) / BPS;

/** A pending order the replay has not filled yet (it fills at the asset's next open). */
interface Pending {
  side: 'buy' | 'sell';
  amount: bigint; // a buy's spend in pBTC, or a sell's quantity
  t: number; // the t of the line the order was decided on
}

/** The bot's own books, mirroring the replay's balances exactly. */
class Shadow {
  btc: bigint = PBTC;
  qty = new Map<string, bigint>([['ETH', 0n], ['SOL', 0n], ['RAY', 0n]]);
  latest = new Map<string, bigint>();
  pending = new Map<string, Pending>();

  /** A line for `asset` arrived: settle its pending order at this candle's open (or drop
   *  it as rejected when this line is later than the very next step), then mark the close. */
  onLine(asset: string, t: number, open: bigint, close: bigint): void {
    const p = this.pending.get(asset);
    if (p !== undefined) {
      if (t === p.t + STEP_MS) {
        if (p.side === 'buy') {
          const q = (afterFee(p.amount) * QTY_PER_UNIT) / open;
          if (q > 0n) {
            this.btc -= p.amount;
            this.qty.set(asset, this.qty.get(asset)! + q);
          }
        } else {
          const gross = value(p.amount, open);
          this.btc += afterFee(gross);
          this.qty.set(asset, this.qty.get(asset)! - p.amount);
        }
      }
      this.pending.delete(asset);
    }
    this.latest.set(asset, close);
  }

  /** Total holdings: BTC plus every position at its latest close, no fee. */
  equity(): bigint {
    let e = this.btc;
    for (const [a, q] of this.qty) {
      if (q > 0n) {
        const latest = this.latest.get(a);
        if (latest !== undefined) e += value(q, latest);
      }
    }
    return e;
  }

  /** A buy of `spend` pBTC fits in the BTC balance once waiting buys are counted. */
  canBuy(spend: bigint): boolean {
    let waiting = 0n;
    for (const p of this.pending.values()) if (p.side === 'buy') waiting += p.amount;
    return spend > 0n && spend <= this.btc - waiting;
  }

  held(asset: string): boolean {
    return (this.qty.get(asset) ?? 0n) > 0n;
  }
}

interface AssetView {
  emaFast: number | null;
  emaSlow: number | null;
  buys: number; // buys made in the current trend (0 when flat)
  lastBuy: number | null; // close at the last buy, for the pyramid gap
}

const shadow = new Shadow();
const views = new Map<string, AssetView>();

function emaUpdate(prev: number | null, price: number, k: number): number {
  return prev === null ? price : price * k + prev * (1 - k);
}

/** The decision for one candle line. A line it cannot read is answered hold. */
function decide(line: string): object {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, close } = c;
  if (
    typeof asset !== 'string' ||
    !Number.isSafeInteger(t) ||
    typeof open !== 'string' ||
    typeof close !== 'string' ||
    !/^[0-9]{1,20}$/.test(open) ||
    !/^[0-9]{1,20}$/.test(close)
  ) {
    return HOLD;
  }
  const o = BigInt(open);
  const k = BigInt(close);
  shadow.onLine(asset, t as number, o, k);

  let v = views.get(asset);
  if (v === undefined) views.set(asset, (v = { emaFast: null, emaSlow: null, buys: 0, lastBuy: null }));
  const price = Number(close);
  v.emaFast = emaUpdate(v.emaFast, price, 2 / (FAST + 1));
  v.emaSlow = emaUpdate(v.emaSlow, price, 2 / (SLOW + 1));
  const eq = shadow.equity();
  const up = v.emaFast > v.emaSlow * (1 + ENTRY_THR);
  const down = v.emaFast < v.emaSlow;

  if (shadow.held(asset)) {
    if (down) {
      v.buys = 0;
      v.lastBuy = null;
      const q = shadow.qty.get(asset)!;
      shadow.pending.set(asset, { side: 'sell', amount: q, t: t as number });
      return { action: 'sell', pct: 100 };
    }
    if (up && v.buys < MAX_BUYS && v.lastBuy !== null && price >= v.lastBuy * (1 + ADD_GAP)) {
      const spend = (eq * BigInt(ADD_PCT)) / 100n;
      if (shadow.canBuy(spend)) {
        shadow.pending.set(asset, { side: 'buy', amount: spend, t: t as number });
        v.buys += 1;
        v.lastBuy = price;
        return { action: 'buy', pct: ADD_PCT };
      }
    }
    return HOLD;
  }
  if (up) {
    const spend = (eq * BigInt(BASE_PCT)) / 100n;
    if (shadow.canBuy(spend)) {
      shadow.pending.set(asset, { side: 'buy', amount: spend, t: t as number });
      v.buys = 1;
      v.lastBuy = price;
      return { action: 'buy', pct: BASE_PCT };
    }
  }
  return HOLD;
}

/** Every line of stdin, split on "\n" alone and decoded as UTF-8; each answered before the next is read on. */
async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

for await (const line of stdinLines()) {
  // Wait for the pipe to take the answer before reading on: one line out per line in, in lockstep.
  if (!process.stdout.write(`${JSON.stringify(decide(line))}\n`)) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
