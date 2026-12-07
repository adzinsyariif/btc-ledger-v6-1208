# BTC Ledger v6 — Deep-dip rider

[![make.fun](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/adzinsyariif/btc-ledger-v6-1208/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/adzinsyariif/btc-ledger-v6-1208/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

Entry for the make.fun bounty [BTC Ledger: Trade 3 Assets, Keep the Most BTC](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4).

A trading bot that starts with 1 BTC of paper money and trades ETH, SOL
and RAY against BTC on 15-minute candles. It sits in cash through the
chop, buys only a deep dip (3.0–3.4% below the 24-candle high), and rides
the recovery with a trailing stop and an 11% take-profit. One position at
a time, always 100% of total holdings. See [STRATEGY.md](STRATEGY.md)
for the full reasoning and the measured results.

## Practice results (kit grader, dev window)

- **Score: 1,135,037,713,716 pBTC**
- Final BTC: 1,168,390,564,589 pBTC
- Worst drawdown: 2.8545%
- Trades: 5, rejected orders: 0

## Run it

```sh
node main.ts
```

It reads candle lines on stdin and writes one decision per line on
stdout (`{"action":"hold"}`, `{"action":"buy","pct":100}` or
`{"action":"sell","pct":100}`), then exits at end of input. Node 22,
no dependencies, no network, no files read.

## License

MIT — see [LICENSE](LICENSE).
