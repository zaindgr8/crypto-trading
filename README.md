# crypto-trading

TradeMate — a crypto trading analyser, paper trading and copy trading web app.

Research tool, not financial advice. No live trading, no leverage, no API keys
needed in v1. All trading in this app is paper trading with virtual money on
live public market data.

## What it does

- **Analyser** — pick BTC, ETH, SOL, BNB, XRP, DOGE, ADA or LINK. Live price
  and candles from the Binance public API (CoinGecko fallback), a 0–100 score
  (Trend 30, Candle/SMC structure 25, Volume/Flow proxy 20, Funding/OI proxy
  15, Volatility/Risk 10), a verdict, entry / stop / target from swing levels,
  a kill-switch checklist, and an embedded TradingView chart.
- **Paper Trading** — start with $10,000 virtual USDT, buy and sell at the live
  Binance price, 0.1% paper fee, holdings, realised/unrealised P&L, trade
  history and a portfolio chart. Saved in your browser (localStorage).
- **Copy Trading** — follow three paper leader strategies (Trend + Whale,
  SMC Sniper, Grid / Funding). Their performance is SIMULATED / PAPER,
  derived from the same live-signal rules — not real trader history.
  Copy trading copies risk too. Past paper performance is not a guarantee.
- **Strategies** — the Top 3 approaches: Trend + Whale Confirmation,
  Liquidity Sweep + Smart Money Reversal, and Funding Arbitrage + Grid.

## Honest labels in v1

- Whale / on-chain flow is a **public-data proxy** (volume, taker-buy volume,
  price/volume divergence) — not real wallet tracking. It is labelled as such
  in the app. Real wallet tracking (Arkham / Glassnode) is a future step.
- Funding / open interest is a **proxy** from price, volume and volatility in
  v1, not a live futures feed.
- Copy-trading leaders are simulated paper strategies, not real people.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3000

## Build

```bash
npm run build
npm start
```

## Tech

Next.js 16, App Router, TypeScript, Tailwind CSS 4. No secrets, no `.env`
with real keys. Live data: Binance public API
(`api.binance.com/api/v3/ticker/24hr`, `/api/v3/klines`) with a CoinGecko
fallback, and the TradingView Advanced Real-Time Chart widget (no key).
