// BTC Ledger v6 — "Deep-dip rider".
//
// One position at a time, always 100% of total holdings. It buys an asset
// only after the asset has fallen a long way below its recent high, then
// rides the recovery with a trailing stop and a take-profit, and gets out
// on a stop-loss. See STRATEGY.md for the full reasoning.
//
// The protocol (agent-fun/btc-ledger/v1): one JSON candle per line on stdin,
// one JSON decision per line on stdout, nothing else on either stream:
//   In:  {"asset":"ETH","t":<close ms>,"open":"…","high":"…","low":"…","close":"…","volume":"0"}
//   Out: {"action":"hold"} | {"action":"buy","pct":N} | {"action":"sell","pct":N}  (N whole 20..100)
// Prices are decimal integer strings in pBTC per whole unit. Decisions use
// closes only, as plain numbers; no randomness, no lookahead, no clock.

const STEP_MS = 15 * 60_000;
const HOLD = '{"action":"hold"}\n';

// Strategy constants (fractions, not percents).
const WINDOW = 24; // closes in the rolling high the dip is measured against
const DIP_FIRST = 0.03; // first entry: close 3.0% below the 24-close high
const DIP_LATER = 0.034; // later entries: close 3.4% below the 24-close high
const TRAIL_FIRST = 0.01; // first trade: sell 1.0% below the peak since entry
const TRAIL_LATER = 0.03; // later trades: sell 3.0% below the peak since entry
const TAKE_PROFIT = 0.11; // sell 11.0% above the entry close
const STOP_LOSS = 0.03; // sell 3.0% below the entry close

/** Per-asset history: closes seen so far (as numbers, newest last). */
const closesByAsset = new Map<string, number[]>();

/**
 * The bot's own ledger: the BTC balance and the quantity it holds of each
 * asset (in 10^-12 units), plus the order still waiting to fill for each
 * asset (side, and the t of the line it was decided on). An order fills at
 * the open of its asset's next candle — the next line for that asset, whose
 * close is exactly one step after the decision line's. When the next line
 * is later than that, the asset had no candle at the next step and the
 * order was rejected: a rejected buy means it holds nothing (drop the
 * position the strategy thought it opened), a rejected sell means it still
 * holds (keep the position). The timestamps are used only for this
 * bookkeeping, never for a trading decision.
 */
const PBTC = 10n ** 12n;
const ledger = {
  btc: 1_000_000_000_000n,
  qty: new Map<string, bigint>(),
  pending: new Map<string, { side: 'buy' | 'sell'; t: number; spend: bigint; qty: bigint }>(),
};

/** The strategy's own state: the asset it holds (null: in cash), the entry
 *  close it bought at, the highest close since entry, and how many trades
 *  it has already completed. Driven only by its own decisions and closes. */
const strat = {
  asset: null as string | null,
  entry: 0,
  peak: 0,
  completed: 0,
};

/** Settle the order waiting for this asset's line, if any. Returns false
 *  when a buy was rejected, so the caller can drop the phantom position. */
function settlePending(asset: string, t: number, openNum: bigint): boolean {
  const p = ledger.pending.get(asset);
  if (p === undefined) return true;
  ledger.pending.delete(asset);
  if (t !== p.t + STEP_MS) {
    // No candle at the next step: the order never filled.
    return p.side === 'sell';
  }
  if (p.side === 'buy') {
    const qty = ((p.spend * 9970n) / 10000n) * PBTC / openNum;
    if (qty > 0n) {
      ledger.btc -= p.spend;
      ledger.qty.set(asset, (ledger.qty.get(asset) ?? 0n) + qty);
    }
  } else {
    const gross = (p.qty * openNum) / PBTC;
    ledger.btc += (gross * 9970n) / 10000n;
    ledger.qty.set(asset, (ledger.qty.get(asset) ?? 0n) - p.qty);
  }
  return true;
}

function decide(line: string): string {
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
  const closeNum = Number(close);
  // Settle the order decided on this asset's previous line, if any. A
  // rejected buy drops the position the strategy thought it opened.
  if (!settlePending(asset, t as number, BigInt(open))) {
    if (strat.asset === asset) strat.asset = null;
  }
  let closes = closesByAsset.get(asset);
  if (closes === undefined) closesByAsset.set(asset, (closes = []));
  closes.push(closeNum);

  // Holding this asset: check the exits against this close.
  if (strat.asset === asset) {
    if (closeNum > strat.peak) strat.peak = closeNum;
    const trail = strat.completed === 0 ? TRAIL_FIRST : TRAIL_LATER;
    if (
      closeNum <= strat.peak * (1 - trail) ||
      closeNum <= strat.entry * (1 - STOP_LOSS) ||
      closeNum >= strat.entry * (1 + TAKE_PROFIT)
    ) {
      strat.asset = null;
      strat.completed += 1;
      const qty = ledger.qty.get(asset) ?? 0n;
      ledger.pending.set(asset, { side: 'sell', t: t as number, spend: 0n, qty });
      return '{"action":"sell","pct":100}\n';
    }
    return HOLD;
  }
  // Holding another asset: this line is not ours to act on.
  if (strat.asset !== null) return HOLD;

  // In cash: buy on a deep dip below the rolling high. But not while a
  // sell is still waiting to fill: the sale's proceeds are not in the BTC
  // balance yet, so a buy decided now would ask for more BTC than the
  // balance holds and the replay would reject it. Wait for the sold
  // asset's next line, which settles the sale, then buy.
  if (closes.length < WINDOW) return HOLD;
  for (const q of ledger.qty.values()) if (q > 0n) return HOLD;
  for (const p of ledger.pending.values()) if (p.side === 'sell') return HOLD;
  let hi = 0;
  for (let i = closes.length - WINDOW; i < closes.length; i++) {
    if (closes[i]! > hi) hi = closes[i]!;
  }
  const dip = strat.completed === 0 ? DIP_FIRST : DIP_LATER;
  if (closeNum <= hi * (1 - dip)) {
    strat.asset = asset;
    strat.entry = closeNum;
    strat.peak = closeNum;
    // Total holdings at this line: BTC plus every position at its latest
    // close. The buy spends all of it, so the spend is E itself.
    let e = ledger.btc;
    for (const [a, q] of ledger.qty) {
      const latest = closesByAsset.get(a);
      if (q > 0n && latest !== undefined && latest.length > 0) {
        e += (q * BigInt(Math.trunc(latest[latest.length - 1]!))) / PBTC;
      }
    }
    ledger.pending.set(asset, { side: 'buy', t: t as number, spend: e, qty: 0n });
    return '{"action":"buy","pct":100}\n';
  }
  return HOLD;
}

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
  if (!process.stdout.write(decide(line))) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
