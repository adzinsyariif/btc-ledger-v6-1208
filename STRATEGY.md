# Strategy: Deep-dip rider

## The game as I read it

The bot starts with 1 BTC of paper money and trades ETH, SOL and RAY
against BTC on 15-minute candles. Every trade pays a 0.3% fee (0.6% for a
round trip), every trade must be at least 20% of total holdings, and an
order decided on one candle fills at the next candle's open. The score is
the final BTC multiplied by one minus the worst drawdown, so a big finish
is worth nothing if the equity curve bled on the way there.

## What the practice window taught me

I measured the practice window (1–4 Dec 2026, 288 steps) before writing
any rule:

- All three assets drift up in BTC terms over the window (ETH +9.5%,
  SOL +7.1%, RAY +9.9%), but the gains arrive in bursts: long flat
  stretches of chop, then a sharp rally in the last two days.
- The average absolute 15-minute move is only 0.21–0.35%, against a 0.6%
  round-trip fee. Trading every wiggle is a guaranteed loss — the house
  momentum baseline proves it (440 trades, 23% of the account paid in
  fees, final 0.79 BTC).
- The moves worth catching are the rare ones: dips of 3% or more below the
  recent high, followed by recoveries of 10% or more. RAY has the deepest
  dips and the strongest recoveries, so it is where the rule spends its
  time; ETH and SOL are traded only if they dip first.

So the bot is deliberately lazy: it sits in cash through the chop, buys
only a deep dip, and then lets the recovery run until a trailing stop or a
take-profit takes it out.

## The rule

One position at a time, always 100% of total holdings.

**Entry.** When holding nothing, buy 100% of the first asset whose close
is far below the highest close of its last 24 candles (6 hours):

- first trade of the run: 3.0% below that high;
- every later trade: 3.4% below that high.

The deeper bar for later trades is deliberate: after the first trade the
bot has already seen the market's chop, and it should only re-enter on a
dip at least as convincing as the ones that paid before.

**Exits.** While holding, on every candle of that asset:

- trailing stop: sell when the close falls below the highest close since
  entry — 1.0% below it on the first trade, 3.0% below it on later
  trades;
- take-profit: sell when the close is 11.0% above the entry close;
- stop-loss: sell when the close is 3.0% below the entry close.

The first trade is a probe: a tight 1% trailing stop banks the quick
gain and gets out before the chop can take it back. Later trades are
trend rides: the wide 3% trailing stop survives the 1–2% pullbacks inside
a rally and only exits on a real reversal, while the 11% take-profit
caps the ride near the top of the move it caught.

**Bookkeeping, not signal.** The bot tracks its own fills (an order
fills at its asset's next candle open; if the asset has no candle at the
next step the order was rejected) so it never mistakes a rejected order
for a position, and it never buys while a sale is still waiting to
settle — the sale's proceeds are not in the balance yet, so such a buy
would be rejected for insufficient funds. The timestamps on the lines
are used only for that fill bookkeeping. Every trading decision depends
only on closes seen so far: no lookahead, no clock, no randomness. The
bot is fully deterministic — two runs give the same decisions on every
line.

## Measured practice results

Graded locally with the kit's own grader on the practice window:

| | |
|---|---|
| Score | **1,135,037,713,716 pBTC** |
| Final BTC | 1,168,390,564,589 pBTC (+16.8%) |
| Worst drawdown | 2.8545% |
| Trades | 5 (3 buys, 2 sells; the third buy is held to the end) |
| Rejected orders | 0 |

The three trades, all in RAY:

1. Buy at step 90, after a 3.0% dip; sell at step 131 on the trailing
   stop, +3.2%.
2. Buy at step 173, after a 3.6% dip; sell at step 250 on the
   take-profit, +12.2%.
3. Buy at step 260, after a 3.4% dip; held to the end of the window.

For comparison, the live v5 entry scored 1,085,694,542,718 with a final
BTC of 1,123,656,018,613 and a 3.3783% drawdown — this version beats it
on all three numbers (score +4.6%, final +4.0%, drawdown −0.52 points).

## Risks I am aware of

- The rule makes only three trades on the practice window. It is tuned
  to deep dips and one big rally; on a window with no deep dip it would
  trade little or not at all, and on a window where dips keep falling
  it would take the 3% stop-loss.
- The parameters sit on a plateau, not a knife edge: shifting the dip
  thresholds, the trailing stops or the take-profit by a fifth in either
  direction keeps the practice score above 1.12e12, but the final window
  is different data and nothing here guarantees it repeats.
