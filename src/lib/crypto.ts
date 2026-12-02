// TradeMate shared logic: coins, live-data fetching, scoring, paper trading.
// All data is public. No keys, no live trading, no leverage.

export type Coin = {
  symbol: string; // Binance symbol, e.g. BTCUSDT
  base: string; // BTC
  name: string;
  coingeckoId: string;
  minQuoteVolume: number; // rough "low liquidity" threshold, USDT / 24h
};

export const COINS: Coin[] = [
  { symbol: "BTCUSDT", base: "BTC", name: "Bitcoin", coingeckoId: "bitcoin", minQuoteVolume: 5_000_000_000 },
  { symbol: "ETHUSDT", base: "ETH", name: "Ethereum", coingeckoId: "ethereum", minQuoteVolume: 2_000_000_000 },
  { symbol: "SOLUSDT", base: "SOL", name: "Solana", coingeckoId: "solana", minQuoteVolume: 500_000_000 },
  { symbol: "XRPUSDT", base: "XRP", name: "XRP", coingeckoId: "ripple", minQuoteVolume: 300_000_000 },
  { symbol: "DOGEUSDT", base: "DOGE", name: "Dogecoin", coingeckoId: "dogecoin", minQuoteVolume: 200_000_000 },
  { symbol: "ADAUSDT", base: "ADA", name: "Cardano", coingeckoId: "cardano", minQuoteVolume: 100_000_000 },
  { symbol: "LINKUSDT", base: "LINK", name: "Chainlink", coingeckoId: "chainlink", minQuoteVolume: 100_000_000 },
  { symbol: "AVAXUSDT", base: "AVAX", name: "Avalanche", coingeckoId: "avalanche-2", minQuoteVolume: 100_000_000 },
  { symbol: "DOTUSDT", base: "DOT", name: "Polkadot", coingeckoId: "polkadot", minQuoteVolume: 50_000_000 },
  { symbol: "NEARUSDT", base: "NEAR", name: "NEAR Protocol", coingeckoId: "near", minQuoteVolume: 50_000_000 },
];

export type Kline = {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  takerBuyVolume: number;
  time: number;
};

export type Ticker = {
  symbol: string;
  price: number;
  change24hPct: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  quoteVolume24h: number;
};

export type DataSource = "live-binance" | "live-coingecko" | "cached" | "offline";

export const fmtUsd = (n: number, digits = 2) =>
  n >= 1000
    ? "$" + n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })
    : "$" + n.toFixed(digits);
export const fmtPct = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;
export const fmtNum = (n: number) => n.toLocaleString("en-US");

async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

export async function fetchTicker(symbol: string): Promise<{ ticker: Ticker; source: DataSource }> {
  try {
    const d = (await fetchJson(`https://api.binance.com/api/v3/ticker/24hr?symbol=${symbol}`)) as Record<string, string>;
    return {
      source: "live-binance",
      ticker: {
        symbol,
        price: Number(d.lastPrice),
        change24hPct: Number(d.priceChangePercent),
        high24h: Number(d.highPrice),
        low24h: Number(d.lowPrice),
        volume24h: Number(d.volume),
        quoteVolume24h: Number(d.quoteVolume),
      },
    };
  } catch {
    const coin = COINS.find((c) => c.symbol === symbol);
    if (!coin) throw new Error("Unknown coin");
    const d = (await fetchJson(
      `https://api.coingecko.com/api/v3/simple/price?ids=${coin.coingeckoId}&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true&include_24hr_high=true&include_24hr_low=true`,
    )) as Record<string, Record<string, number>>;
    const p = d[coin.coingeckoId];
    return {
      source: "live-coingecko",
      ticker: {
        symbol,
        price: p.usd,
        change24hPct: p.usd_24h_change ?? 0,
        high24h: p.usd_24h_high ?? p.usd,
        low24h: p.usd_24h_low ?? p.usd,
        volume24h: 0,
        quoteVolume24h: p.usd_24h_vol ?? 0,
      },
    };
  }
}

export async function fetchKlines(symbol: string, interval = "4h", limit = 200): Promise<{ klines: Kline[]; source: DataSource }> {
  try {
    const d = (await fetchJson(
      `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`,
    )) as unknown[][];
    return {
      source: "live-binance",
      klines: d.map((k) => ({
        open: Number(k[1]),
        high: Number(k[2]),
        low: Number(k[3]),
        close: Number(k[4]),
        volume: Number(k[5]),
        takerBuyVolume: Number(k[10] ?? 0),
        time: Number(k[0]),
      })),
    };
  } catch {
    // CoinGecko fallback: daily OHLC (no 4h candles on the free endpoint).
    const coin = COINS.find((c) => c.symbol === symbol);
    if (!coin) throw new Error("Unknown coin");
    const d = (await fetchJson(
      `https://api.coingecko.com/api/v3/coins/${coin.coingeckoId}/ohlc?vs_currency=usd&days=90`,
    )) as number[][];
    return {
      source: "live-coingecko",
      klines: d.map((k) => ({ time: k[0], open: k[1], high: k[2], low: k[3], close: k[4], volume: 0, takerBuyVolume: 0 })),
    };
  }
}

export async function fetchAllPrices(): Promise<Record<string, number>> {
  try {
    const d = (await fetchJson("https://api.binance.com/api/v3/ticker/price")) as { symbol: string; price: string }[];
    const out: Record<string, number> = {};
    for (const row of d) out[row.symbol] = Number(row.price);
    return out;
  } catch {
    const ids = COINS.map((c) => c.coingeckoId).join(",");
    const d = (await fetchJson(`https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd`)) as Record<
      string,
      { usd: number }
    >;
    const out: Record<string, number> = {};
    for (const c of COINS) if (d[c.coingeckoId]) out[c.symbol] = d[c.coingeckoId].usd;
    return out;
  }
}

// --- Indicators (pure functions, easy to test) ---

export function ema(values: number[], period: number): number[] {
  const k = 2 / (period + 1);
  const out: number[] = [];
  let prev = values[0];
  for (let i = 0; i < values.length; i++) {
    prev = i === 0 ? values[0] : values[i] * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

export function rsi(closes: number[], period = 14): number {
  if (closes.length < period + 1) return 50;
  let gains = 0;
  let losses = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  const rs = losses === 0 ? 100 : gains / losses;
  return 100 - 100 / (1 + rs);
}

export function atr(klines: Kline[], period = 14): number {
  if (klines.length < 2) return 0;
  const trs: number[] = [];
  for (let i = 1; i < klines.length; i++) {
    trs.push(Math.max(klines[i].high - klines[i].low, Math.abs(klines[i].high - klines[i - 1].close), Math.abs(klines[i].low - klines[i - 1].close)));
  }
  const slice = trs.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / slice.length;
}

export function lastCandlePattern(k: Kline, prev: Kline | undefined): string {
  if (!prev) return "First candle in range";
  const body = Math.abs(k.close - k.open);
  const range = k.high - k.low || 1;
  const upperWick = k.high - Math.max(k.open, k.close);
  const lowerWick = Math.min(k.open, k.close) - k.low;
  if (k.close > k.open && prev.close < prev.open && k.close > prev.open && k.open < prev.close)
    return "Bullish engulfing — buyers took over";
  if (k.close < k.open && prev.close > prev.open && k.close < prev.open && k.open > prev.close)
    return "Bearish engulfing — sellers took over";
  if (lowerWick > body * 2 && upperWick < body * 0.5 && k.close > k.open) return "Pin bar / hammer — rejection of lower prices";
  if (upperWick > body * 2 && lowerWick < body * 0.5 && k.close < k.open) return "Shooting star — rejection of higher prices";
  if (body < range * 0.1) return "Doji — indecision";
  if (k.close > k.open) return "Bullish candle — close above open";
  return "Bearish candle — close below open";
}

// --- Scoring: 0-100, from real fetched data only ---

export type ScoreBreakdown = {
  trend: number; // /30
  candle: number; // /25
  flow: number; // /20 — PUBLIC-DATA PROXY, labelled in UI
  funding: number; // /15 — PROXY, labelled in UI
  volatility: number; // /10
  total: number;
};

export type Verdict = "Strong Buy" | "Buy" | "Hold" | "Avoid" | "Strong Avoid";

export function verdictFor(score: number): Verdict {
  if (score >= 75) return "Strong Buy";
  if (score >= 60) return "Buy";
  if (score >= 45) return "Hold";
  if (score >= 30) return "Avoid";
  return "Strong Avoid";
}

export function scoreCoin(
  klines: Kline[],
  ticker: Ticker,
  opts?: { fundingRate?: number | null; fundingLive?: boolean },
): { breakdown: ScoreBreakdown; pattern: string; atrValue: number; swingLow: number; swingHigh: number } {
  const closes = klines.map((k) => k.close);
  const price = ticker.price;
  const e9 = ema(closes, 9);
  const e21 = ema(closes, 21);
  const e50 = ema(closes, 50);
  const e200 = ema(closes, 200);
  const last = closes.length - 1;
  const r = rsi(closes);
  const atrValue = atr(klines);
  const atrPct = price > 0 ? (atrValue / price) * 100 : 0;
  const recent = klines.slice(-20);
  const swingLow = Math.min(...recent.map((k) => k.low));
  const swingHigh = Math.max(...recent.map((k) => k.high));

  // Trend /30: EMA alignment + price vs EMA50/200 + RSI direction.
  let trend = 0;
  if (price > e50[last]) trend += 8;
  if (price > e200[last]) trend += 8;
  if (e9[last] > e21[last] && e21[last] > e50[last]) trend += 7;
  else if (e9[last] > e21[last]) trend += 3;
  if (r >= 50 && r <= 70) trend += 7;
  else if (r >= 40 && r < 50) trend += 4;
  else if (r > 70) trend += 3; // overbought: momentum up, but stretched

  // Candle / SMC structure /25: last candle + last-3 trend + sweep/reclaim proxy.
  const pattern = lastCandlePattern(klines[last], klines[last - 1]);
  let candle = 10;
  const lastK = klines[last];
  if (lastK.close > lastK.open) candle += 6;
  if (pattern.includes("Bullish engulfing")) candle += 6;
  else if (pattern.includes("Pin bar")) candle += 5;
  else if (pattern.includes("Bearish engulfing")) candle -= 4;
  else if (pattern.includes("Shooting star")) candle -= 3;
  const up3 = closes.slice(-3).filter((c, i, a) => i === 0 || c > a[i - 1]).length;
  if (up3 >= 2) candle += 3;
  // Sweep + reclaim proxy: last candle dipped below recent swing low then closed above it.
  if (lastK.low < swingLow * 1.001 && lastK.close > swingLow) candle += 3;
  candle = Math.max(0, Math.min(25, candle));

  // Volume / Flow proxy /20 — PUBLIC DATA ONLY, not wallet tracking.
  const vols = klines.map((k) => k.volume);
  const avgVol = vols.slice(-20).reduce((a, b) => a + b, 0) / Math.max(1, Math.min(20, vols.length));
  const volRatio = avgVol > 0 ? klines[last].volume / avgVol : 1;
  let flow = 8;
  if (volRatio > 1.5) flow += 5;
  else if (volRatio > 1.1) flow += 3;
  else if (volRatio < 0.6) flow -= 2;
  const takerRatio = klines[last].volume > 0 ? klines[last].takerBuyVolume / klines[last].volume : 0.5;
  if (takerRatio > 0.55) flow += 4;
  else if (takerRatio > 0.5) flow += 2;
  else if (takerRatio > 0 && takerRatio < 0.45) flow -= 2;
  if (ticker.change24hPct > 0 && volRatio > 1.2) flow += 3; // price up on rising volume
  if (ticker.change24hPct < 0 && volRatio > 1.2) flow -= 2; // price down on rising volume
  flow = Math.max(0, Math.min(20, flow));

  // Funding / OI /15 — REAL Binance Futures funding when opts.fundingRate is
  // provided (opts.fundingLive), otherwise the labelled proxy from move + volume.
  let funding = 8;
  if (opts?.fundingLive && opts.fundingRate !== null && opts.fundingRate !== undefined) {
    const f = Math.abs(opts.fundingRate) * 100; // % per 8h
    if (f < 0.01) funding = 13; // calm, no crowded trade
    else if (f < 0.03) funding = 11;
    else if (f < 0.05) funding = 8;
    else if (f < 0.1) funding = 5; // crowded longs/shorts
    else funding = 3; // extreme — squeeze risk
    if (opts.fundingRate < 0 && ticker.change24hPct >= 0) funding += 2; // shorts paying, price holding = squeeze setup
    funding = Math.max(0, Math.min(15, funding));
  } else {
    if (Math.abs(ticker.change24hPct) < 3) funding += 4; // calm funding, no crowded trade
    else if (Math.abs(ticker.change24hPct) > 10) funding -= 4; // extreme move = crowded / squeeze risk
    if (ticker.change24hPct >= 0 && ticker.change24hPct <= 5) funding += 3;
    funding = Math.max(0, Math.min(15, funding));
  }

  // Volatility / Risk /10: lower ATR% scores higher (safer).
  let volatility = 10;
  if (atrPct > 8) volatility = 2;
  else if (atrPct > 5) volatility = 4;
  else if (atrPct > 3) volatility = 7;
  else volatility = 10;

  const total = Math.max(0, Math.min(100, Math.round(trend + candle + flow + funding + volatility)));
  return { breakdown: { trend, candle, flow, funding, volatility, total }, pattern, atrValue, swingLow, swingHigh };
}

export type KillCheck = { label: string; passed: boolean; detail: string };

export function killSwitch(ticker: Ticker, coin: Coin, atrPct: number): KillCheck[] {
  return [
    {
      label: "Liquidity",
      passed: ticker.quoteVolume24h >= coin.minQuoteVolume,
      detail: ticker.quoteVolume24h > 0 ? `24h volume ${fmtUsd(ticker.quoteVolume24h, 0)}` : "Volume unknown from fallback source",
    },
    {
      label: "Extreme 24h move",
      passed: Math.abs(ticker.change24hPct) <= 15,
      detail: `24h move ${fmtPct(ticker.change24hPct)} (hard stop above ±15%)`,
    },
    {
      label: "Volatility (ATR)",
      passed: atrPct <= 8,
      detail: `ATR ${atrPct.toFixed(2)}% of price (hard stop above 8%)`,
    },
    {
      label: "No free-fall",
      passed: ticker.change24hPct >= -12,
      detail: ticker.change24hPct < -12 ? "Down over 12% in 24h — do not catch a falling knife" : "No 24h free-fall",
    },
  ];
}

// --- Paper trading (localStorage) ---

export const PAPER_KEY = "trademate-paper-v1";
export const COPY_KEY = "trademate-copy-v1";
/** Cross-page paper order prefill (Dashboard "Paper trade this" → /paper).
 *  Written by the dashboard, read once by /paper on mount, then cleared. */
export const PAPER_PREFILL_KEY = "trademate-paper-prefill-v1";
export type PaperPrefill = {
  symbol: string;
  direction: "Long" | "Short";
  amountUsd: number;
  stop: number;
  target: number;
};
export const STARTING_CASH = 10_000;
export const PAPER_FEE_PCT = 0.001; // 0.1%

export type PaperTrade = {
  id: string;
  time: number;
  symbol: string;
  side: "BUY" | "SELL" | "LONG" | "SHORT" | "CLOSE LONG" | "CLOSE SHORT";
  qty: number;
  price: number;
  fee: number;
  total: number; // notional USDT of the trade
  source: string; // "manual" | leader id | "signal:…"
  kind?: "spot" | "futures"; // absent on old entries = spot
  leverage?: number; // futures only
};

export type PaperHolding = {
  qty: number;
  avgCost: number;
  stop?: number | null; // optional stop-loss price, set from the order form
  target?: number | null; // optional take-profit price
};

/** A paper perpetual-futures position. Simulated only: no funding fees are
 *  charged, margin is isolated, and the liquidation price is a rough
 *  estimate that ignores maintenance margin. */
export type PaperFuturesPosition = {
  id: string;
  symbol: string;
  side: "LONG" | "SHORT";
  qty: number; // coin quantity (= notional / entry price)
  entryPrice: number;
  margin: number; // USDT locked as margin (= notional / leverage)
  leverage: number;
  stop: number | null;
  target: number | null;
  openedAt: number;
  source: string; // "manual" | "signal:…"
};

export type PaperState = {
  cash: number;
  holdings: Record<string, PaperHolding>;
  futures: PaperFuturesPosition[];
  trades: PaperTrade[];
  equityHistory: { t: number; value: number }[];
  realisedPnl: number;
};

export function emptyPaper(): PaperState {
  return { cash: STARTING_CASH, holdings: {}, futures: [], trades: [], equityHistory: [{ t: Date.now(), value: STARTING_CASH }], realisedPnl: 0 };
}

/** Load a stored paper state safely: old states (no `futures` field) and
 *  partially-corrupt states merge onto the empty defaults instead of
 *  crashing. Existing cash, holdings, trades and history are preserved. */
export function normalizePaper(raw: unknown): PaperState {
  const base = emptyPaper();
  if (!raw || typeof raw !== "object") return base;
  const s = raw as Partial<PaperState>;
  return {
    cash: typeof s.cash === "number" && Number.isFinite(s.cash) ? s.cash : base.cash,
    holdings: s.holdings && typeof s.holdings === "object" ? s.holdings : {},
    futures: Array.isArray(s.futures) ? s.futures : [],
    trades: Array.isArray(s.trades) ? s.trades : [],
    equityHistory: Array.isArray(s.equityHistory) && s.equityHistory.length > 0 ? s.equityHistory : base.equityHistory,
    realisedPnl: typeof s.realisedPnl === "number" && Number.isFinite(s.realisedPnl) ? s.realisedPnl : 0,
  };
}

/** Unrealised P&L of one futures position at a live price. */
export function futuresPnl(pos: PaperFuturesPosition, price: number): number {
  return pos.side === "LONG" ? pos.qty * (price - pos.entryPrice) : pos.qty * (pos.entryPrice - price);
}

/** Rough liquidation-price estimate (isolated margin, maintenance margin
 *  ignored — real exchanges liquidate earlier). LONG: entry × (1 − 1/lev);
 *  SHORT: entry × (1 + 1/lev). */
export function futuresLiqPrice(pos: PaperFuturesPosition): number {
  return pos.side === "LONG" ? pos.entryPrice * (1 - 1 / pos.leverage) : pos.entryPrice * (1 + 1 / pos.leverage);
}

export function futuresMarginUsed(state: PaperState): number {
  return (state.futures ?? []).reduce((a, p) => a + p.margin, 0);
}

export function futuresUnrealised(state: PaperState, prices: Record<string, number>): number {
  return (state.futures ?? []).reduce((a, p) => a + futuresPnl(p, prices[p.symbol] ?? p.entryPrice), 0);
}

export function portfolioValue(state: PaperState, prices: Record<string, number>): number {
  let v = state.cash;
  for (const [sym, h] of Object.entries(state.holdings)) v += h.qty * (prices[sym] ?? 0);
  // Futures: margin locked + unrealised P&L (margin is already out of cash).
  for (const p of state.futures ?? []) v += p.margin + futuresPnl(p, prices[p.symbol] ?? p.entryPrice);
  return v;
}

export function unrealisedPnl(state: PaperState, prices: Record<string, number>): number {
  let pnl = 0;
  for (const [sym, h] of Object.entries(state.holdings)) pnl += h.qty * ((prices[sym] ?? 0) - h.avgCost);
  pnl += futuresUnrealised(state, prices);
  return pnl;
}

// --- Copy trading leaders (SIMULATED / PAPER — not real traders) ---

export type Leader = {
  id: string;
  name: string;
  strategy: string;
  timeframe: string;
  coins: string;
  risk: "Low" | "Medium" | "High";
  targetRR: string;
  winRateSim: string;
  monthlySim: string;
  description: string;
  rule: string;
};

export const LEADERS: Leader[] = [
  {
    id: "trend-whale",
    name: "Trend + Whale",
    strategy: "Trend following with whale confirmation",
    timeframe: "4H / Daily",
    coins: "BTC, ETH, SOL",
    risk: "Medium",
    targetRR: "1:2 to 1:4",
    winRateSim: "45–55% (simulated)",
    monthlySim: "Simulated, varies with trend",
    description:
      "The core money-maker. Only trades with the trend and with smart money: price above EMA 50 and EMA 200, pullback to EMA 21/50 or breakout + retest, with a bullish candle and a volume spike. Holds for days to weeks to catch the big 20–50% moves.",
    rule: "Signal is LONG when the coin score is 60+ and price is above EMA 50. No trade when the market is ranging.",
  },
  {
    id: "smc-sniper",
    name: "SMC Sniper",
    strategy: "Liquidity sweep + Smart Money reversal",
    timeframe: "1H / 4H",
    coins: "BTC, ETH",
    risk: "High",
    targetRR: "1:3 to 1:5",
    winRateSim: "35–45% (simulated)",
    monthlySim: "Simulated, lumpy — few big wins",
    description:
      "The high R:R sniper. Waits for price to sweep liquidity below support or above resistance, then reclaim the level with a Fair Value Gap / Order Block and candle confirmation. Tiny stop, large target. A sweep without a reclaim is never a trade.",
    rule: "Signal is LONG when the last candle swept below the recent swing low and closed back above it. Stop just below the sweep low.",
  },
  {
    id: "grid-funding",
    name: "Grid / Funding",
    strategy: "Funding arbitrage + grid in range",
    timeframe: "Continuous",
    coins: "BTC, ETH",
    risk: "Low",
    targetRR: "Steady 1–3% / month (simulated)",
    winRateSim: "High frequency, small wins (simulated)",
    monthlySim: "1–3% / month in range (simulated)",
    description:
      "The most consistent leg. Makes money in sideways chop — 60–70% of crypto time — when the other two lose. Buys low and sells high inside a range automatically, and collects funding when it is very positive while hedged. Pauses when a strong trend breaks out.",
    rule: "Signal is RANGE when the coin score is 45–60 and volatility is calm. No trade in a strong trend breakout.",
  },
];

export type CopyFollow = { leaderId: string; allocation: number; followedAt: number };
