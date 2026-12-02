// TradeMate Signals: TradingView-Ideas-style trade ideas, generated from the
// existing analyser score + live price + live candles. No invented prices:
// every level is computed from live price, ATR and the recent swing high/low.
// Every signal carries an invalidation level and a stop. No leverage.
// All signals are UNTESTED — the Bible rules have not been backtested yet.

import {
  atr,
  ema,
  killSwitch,
  rsi,
  scoreCoin,
  verdictFor,
  type Coin,
  type DataSource,
  type Kline,
  type ScoreBreakdown,
  type Ticker,
} from "./crypto";

export const SIGNALS_KEY = "trademate-signals-v1";
export const SIGNAL_WATCHLIST_KEY = "trademate-signal-watchlist-v1";

/**
 * Shared watchlist storage — ONE key and ONE read/write path, used by both
 * /paper and /dashboard. Never read/write the key directly elsewhere: use
 * these helpers so the two pages can never drift into two separate lists.
 * (Root-cause note, Dec 2026: the old /paper code wrote the same key, but
 * the button gave no feedback at the tap point — see paper/page.tsx.)
 */
export function loadSignalWatchlist(): WatchlistEntry[] {
  try {
    if (typeof localStorage === "undefined") return [];
    return JSON.parse(localStorage.getItem(SIGNAL_WATCHLIST_KEY) ?? "[]") as WatchlistEntry[];
  } catch {
    return [];
  }
}

export function saveSignalWatchlist(entries: WatchlistEntry[]): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(SIGNAL_WATCHLIST_KEY, JSON.stringify(entries));
  } catch {
    // Storage full/blocked — the in-memory list still works for this visit.
  }
}

export function isSymbolWatched(watchlist: WatchlistEntry[], symbol: string): boolean {
  return watchlist.some((w) => w.symbol === symbol);
}

// Paper account the risk block is sized on (same as the paper portfolio).
export const SIGNAL_ACCOUNT_USD = 10_000;
export const SIGNAL_RISK_PCT = 0.01; // 1% default
export const SIGNAL_RISK_USD = SIGNAL_ACCOUNT_USD * SIGNAL_RISK_PCT; // $100
export const SIGNAL_MAX_DAILY_LOSS_USD = SIGNAL_ACCOUNT_USD * 0.03; // 3% daily cap

export type SignalDirection = "Long" | "Short" | "Range" | "Watch";
export type SignalStrategyId = "trend-whale" | "smc-sniper" | "grid-funding" | "none";
export type SignalStatus = "Active" | "Watching" | "Invalidated" | "Target hit" | "Stopped out";
export type Confidence = "High" | "Medium" | "Low";

export const STRATEGY_LABELS: Record<SignalStrategyId, string> = {
  "trend-whale": "Trend + Whale",
  "smc-sniper": "Liquidity Sweep + SMC",
  "grid-funding": "Funding Arbitrage + Grid",
  none: "No setup",
};

export const STRATEGY_TIMEFRAMES: Record<SignalStrategyId, string> = {
  "trend-whale": "4H / Daily",
  "smc-sniper": "1H / 4H",
  "grid-funding": "Continuous (range)",
  none: "—",
};

export type Signal = {
  id: string;
  symbol: string;
  base: string;
  name: string;
  direction: SignalDirection;
  strategy: SignalStrategyId;
  timeframe: string; // the timeframe this signal was generated on (1h / 4h / 1d)
  score: number;
  scoreAtPublish: number;
  verdict: string;
  breakdown: ScoreBreakdown;
  pattern: string;
  confidence: Confidence;
  // Key-levels map — entry is a ZONE (entryLow..entryHigh), never a fake exact price.
  entryLow: number;
  entryHigh: number;
  entryMid: number;
  stop: number;
  stopNote: string;
  target1: number;
  target2: number;
  target1R: number;
  target2R: number;
  invalidation: number;
  invalidationNote: string;
  swingLow: number;
  swingHigh: number;
  atrValue: number;
  atrPct: number;
  // Risk block (1% risk on a $10,000 paper account, no leverage).
  riskUsd: number;
  positionSizeUsd: number;
  positionSizeCapped: boolean;
  qty: number;
  stopDistancePct: number;
  maxDailyLossUsd: number;
  // Reasoning + scenario tree.
  reasoning: string[];
  scenarioPrimary: string;
  scenarioAlternative: string;
  scenarioInvalidation: string;
  killBlocked: boolean;
  killReasons: string[];
  fundingLive: boolean;
  fundingRate: number | null;
  source: DataSource; // candle source
  candleNote: string;
  publishedAt: number;
  priceAtPublish: number;
};

export type WatchlistEntry = {
  id: string;
  signalId: string;
  symbol: string;
  base: string;
  direction: SignalDirection;
  strategy: SignalStrategyId;
  timeframe: string;
  entryLow: number;
  entryHigh: number;
  entryMid: number;
  stop: number;
  target1: number;
  target2: number;
  scoreAtPublish: number;
  priceAtPublish: number;
  addedAt: number;
  paperTradeId: string | null; // paper portfolio trade id when a Long was bought
  note: string;
};

export function timeframeLabel(interval: string): string {
  if (interval === "1h") return "1H";
  if (interval === "1d") return "Daily";
  return "4H";
}

function confidenceFor(score: number, direction: SignalDirection): Confidence {
  if (direction === "Watch") return "Low";
  if (score >= 75) return "High";
  if (score >= 60) return "Medium";
  return "Low";
}

/** Live status of a published signal, evaluated from the current live price. */
export function evaluateStatus(
  s: Pick<Signal, "direction" | "stop" | "target1" | "target2" | "invalidation">,
  livePrice: number,
): { status: SignalStatus; note: string } {
  if (!livePrice || livePrice <= 0) return { status: "Watching", note: "Waiting for a live price." };
  if (s.direction === "Watch") return { status: "Watching", note: "No setup yet — waiting for the trigger level." };
  if (s.direction === "Long" || s.direction === "Range") {
    if (livePrice <= s.stop) return { status: "Stopped out", note: `Price ${livePrice.toLocaleString()} is at/below the stop — idea failed.` };
    if (livePrice <= s.invalidation && s.direction === "Long")
      return { status: "Invalidated", note: "Price closed through the invalidation level — idea no longer valid." };
    if (livePrice >= s.target2) return { status: "Target hit", note: "Target 2 reached — take profits / trail the stop." };
    if (livePrice >= s.target1) return { status: "Target hit", note: "Target 1 reached — partial profits per the plan." };
    return { status: "Active", note: "Idea is live — price is between entry and the targets." };
  }
  // Short
  if (livePrice >= s.stop) return { status: "Stopped out", note: "Price is at/above the stop — idea failed." };
  if (livePrice >= s.invalidation)
    return { status: "Invalidated", note: "Price closed through the invalidation level — idea no longer valid." };
  if (livePrice <= s.target2) return { status: "Target hit", note: "Target 2 reached — take profits / trail the stop." };
  if (livePrice <= s.target1) return { status: "Target hit", note: "Target 1 reached — partial profits per the plan." };
  return { status: "Active", note: "Idea is live — price is between entry and the targets." };
}

export function buildSignal(
  coin: Coin,
  ticker: Ticker,
  klines: Kline[],
  interval: string,
  opts?: { fundingRate?: number | null; fundingLive?: boolean; source?: DataSource },
): Signal | null {
  if (klines.length < 30 || ticker.price <= 0) return null;
  const price = ticker.price;
  const scored = scoreCoin(klines, ticker, {
    fundingRate: opts?.fundingRate ?? null,
    fundingLive: opts?.fundingLive ?? false,
  });
  const { breakdown, pattern, atrValue, swingLow, swingHigh } = scored;
  const closes = klines.map((k) => k.close);
  const last = closes.length - 1;
  const e50 = ema(closes, 50);
  const e200 = ema(closes, 200);
  const r = rsi(closes);
  const atrPct = (atrValue / price) * 100;
  const lastK = klines[last];
  const kills = killSwitch(ticker, coin, atrPct);
  const failedKills = kills.filter((k) => !k.passed);
  const fundingLive = opts?.fundingLive === true && opts.fundingRate !== null && opts.fundingRate !== undefined;

  // Sweep detection (close-based, per the Bible: a wick through is a sweep,
  // a close through is a break). Same proxy the scorer uses.
  const sweptBelow = lastK.low < swingLow * 1.001 && lastK.close > swingLow;
  const sweptAbove = lastK.high > swingHigh * 0.999 && lastK.close < swingHigh;
  const aboveEma50 = price > e50[last];
  const aboveEma200 = price > e200[last];
  const belowEma50 = price < e50[last];
  const belowEma200 = price < e200[last];

  // --- Pick the strategy / direction (Top 3 only) ---
  let direction: SignalDirection = "Watch";
  let strategy: SignalStrategyId = "none";
  const reasoning: string[] = [];

  if ((sweptBelow || sweptAbove) && (coin.base === "BTC" || coin.base === "ETH")) {
    // Top 2 — Liquidity Sweep + SMC. Sweep alone is NOT a reversal (TradingView
    // BTC idea warning): require the reclaim close, which the sweep test does.
    strategy = "smc-sniper";
    direction = sweptBelow ? "Long" : "Short";
    reasoning.push(
      sweptBelow
        ? `Sell-side sweep: last candle dipped below the recent swing low (${swingLow.toLocaleString()}) and closed back above it — stops taken, then reclaimed.`
        : `Buy-side sweep: last candle pushed above the recent swing high (${swingHigh.toLocaleString()}) and closed back below it — stops taken, then rejected.`,
    );
    reasoning.push("Sweep alone is not a reversal — the reclaim close is the confirmation. No reclaim, no trade.");
  } else if (breakdown.total >= 60 && breakdown.trend >= 15 && aboveEma50 && aboveEma200) {
    // Top 1 — Trend + Whale, long.
    strategy = "trend-whale";
    direction = "Long";
    reasoning.push(`Trend aligned: price above EMA 50 and EMA 200, trend component ${breakdown.trend}/30.`);
    reasoning.push(`RSI ${r.toFixed(0)} — momentum ${r >= 50 ? "with" : "against"} the trend.`);
  } else if (breakdown.total <= 30 && breakdown.trend <= 10 && belowEma50 && belowEma200) {
    // Top 1, short side: trend is down on both EMAs.
    strategy = "trend-whale";
    direction = "Short";
    reasoning.push(`Downtrend: price below EMA 50 and EMA 200, trend component only ${breakdown.trend}/30.`);
    reasoning.push(`RSI ${r.toFixed(0)} — momentum is down. Short only as a paper idea; the paper portfolio is long-only.`);
  } else if (breakdown.total >= 45 && breakdown.total < 60 && Math.abs(ticker.change24hPct) < 5 && atrPct <= 5) {
    // Top 3 — Funding Arbitrage + Grid in range.
    strategy = "grid-funding";
    direction = "Range";
    reasoning.push(`Sideways: score ${breakdown.total} (in the 45–60 range band), 24h move ${ticker.change24hPct.toFixed(2)}%, ATR ${atrPct.toFixed(2)}% — grid conditions, not trend conditions.`);
    if (fundingLive && opts.fundingRate !== null && opts.fundingRate !== undefined)
      reasoning.push(`Live Binance Futures funding ${(opts.fundingRate * 100).toFixed(4)}% / 8h — ${opts.fundingRate > 0.0005 ? "positive funding: longs pay shorts" : "funding calm"}.`);
    reasoning.push("Grid pauses on a trend breakout — a close outside the range invalidates the range idea.");
  } else {
    reasoning.push(
      breakdown.total >= 60
        ? `Score ${breakdown.total} is high but the trend filter failed (price/EMA alignment) — no clean Top 1 entry. Waiting.`
        : breakdown.total >= 45
          ? `Score ${breakdown.total} — in the middle. No sweep, no clean trend, no calm range. Waiting is a position.`
          : `Score ${breakdown.total} (${verdictFor(breakdown.total)}) — too weak for a setup. Waiting.`,
    );
  }

  // Kill-switch overrides everything: a failed check means NO trade.
  let killBlocked = false;
  const killReasons: string[] = [];
  if (failedKills.length > 0) {
    killBlocked = true;
    killReasons.push(...failedKills.map((k) => `${k.label}: ${k.detail}`));
    if (direction !== "Watch") {
      reasoning.push(`Kill-switch blocked this idea: ${failedKills.map((k) => k.label).join(", ")}. Downgraded to Watch.`);
      direction = "Watch";
      strategy = "none";
    }
  }

  // --- Levels: computed from live price + ATR + swing levels, never invented ---
  const tf = timeframeLabel(interval);
  const id = `${coin.symbol}-${strategy}-${tf}-${Date.now()}`;
  const publishedAt = Date.now();
  const entryMid = price;
  const entryHalf = Math.max(atrValue * 0.25, price * 0.001);
  let stop = 0;
  let stopNote = "";
  let target1 = 0;
  let target2 = 0;
  let target1R = 0;
  let target2R = 0;
  let invalidation = 0;
  let invalidationNote = "";
  let scenarioPrimary = "";
  let scenarioAlternative = "";
  let scenarioInvalidation = "";

  if (direction === "Long") {
    // Stop just below the swing low (Top 2 rule); if the swing low is too far
    // (>2.5× ATR) the risk is untradeable, so use a 1.5× ATR stop and say so.
    const swingStop = swingLow * 0.995;
    const swingDist = price - swingStop;
    if (swingDist > 0 && swingDist <= atrValue * 2.5) {
      stop = swingStop;
      stopNote = "Just below the recent swing low (last 20 candles).";
    } else {
      stop = price - atrValue * 1.5;
      stopNote = "ATR-based (1.5× ATR) — the swing low is too far away for a sensible stop.";
    }
    const risk = entryMid - stop;
    if (strategy === "smc-sniper") {
      target1R = 3;
      target2R = 5;
    } else {
      target1R = 2;
      target2R = 3;
    }
    target1 = entryMid + risk * target1R;
    target2 = entryMid + risk * target2R;
    invalidation = stop;
    invalidationNote = "A close below the stop kills the idea — exit, do not average down.";
    scenarioPrimary = `Price holds the entry zone, then pushes to Target 1 (${target1R}R). Take partial profits there, move the stop to breakeven.`;
    scenarioAlternative = `Price dips to the entry zone and reclaims it with a bullish candle — same idea, later entry. If it closes below the stop, the alternative is dead too.`;
    scenarioInvalidation = `A close below ${stop.toLocaleString()} invalidates the idea. Stop out, log it in the journal, move on.`;
  } else if (direction === "Short") {
    const swingStop = swingHigh * 1.005;
    const swingDist = swingStop - price;
    if (swingDist > 0 && swingDist <= atrValue * 2.5) {
      stop = swingStop;
      stopNote = "Just above the recent swing high (last 20 candles).";
    } else {
      stop = price + atrValue * 1.5;
      stopNote = "ATR-based (1.5× ATR) — the swing high is too far away for a sensible stop.";
    }
    const risk = stop - entryMid;
    if (strategy === "smc-sniper") {
      target1R = 3;
      target2R = 5;
    } else {
      target1R = 2;
      target2R = 3;
    }
    target1 = entryMid - risk * target1R;
    target2 = entryMid - risk * target2R;
    invalidation = stop;
    invalidationNote = "A close above the stop kills the idea — exit, do not average down.";
    scenarioPrimary = `Price holds below the entry zone, then drops to Target 1 (${target1R}R). Take partial profits there, move the stop to breakeven.`;
    scenarioAlternative = `Price retests the entry zone from below and rejects it with a bearish candle — same idea, later entry. If it closes above the stop, the alternative is dead too.`;
    scenarioInvalidation = `A close above ${stop.toLocaleString()} invalidates the idea. Stop out, log it in the journal, move on.`;
  } else if (direction === "Range") {
    // Grid: the range IS the idea. Entry zone is the whole range; stop is a
    // range break below the swing low; targets are the range mid and range high.
    stop = swingLow * 0.995;
    stopNote = "Range break — a close below the range low ends the grid idea.";
    target1 = (swingLow + swingHigh) / 2;
    target2 = swingHigh;
    const risk = entryMid - stop;
    target1R = risk > 0 ? (target1 - entryMid) / risk : 0;
    target2R = risk > 0 ? (target2 - entryMid) / risk : 0;
    invalidation = stop;
    invalidationNote = "A close below the range low = trend breakout — pause the grid, do not keep buying the dip.";
    scenarioPrimary = `Price keeps oscillating inside the range — grid buys low / sells high, collecting small wins. Target 1 is the range mid, Target 2 the range high.`;
    scenarioAlternative = `Price breaks above the range high — the grid idea is done, but a Trend + Whale long may replace it. Re-score before acting.`;
    scenarioInvalidation = `A close below ${stop.toLocaleString()} breaks the range down — grid paused, idea invalidated.`;
  } else {
    // Watch: no trade, so no entry and no targets. The invalidation level is
    // the level that would CREATE a setup — shown so the wait is concrete.
    stop = swingLow * 0.995;
    stopNote = "No trade — this is the level a long setup would need to hold.";
    target1 = 0;
    target2 = 0;
    target1R = 0;
    target2R = 0;
    invalidation = swingLow;
    invalidationNote = "Watching: a sweep + reclaim of this level, or a trend break above the swing high, would create a setup.";
    scenarioPrimary = `A sweep below ${swingLow.toLocaleString()} followed by a reclaim close would create a Liquidity Sweep + SMC long.`;
    scenarioAlternative = `A clean break and close above the swing high (${swingHigh.toLocaleString()}) with volume would create a Trend + Whale long.`;
    scenarioInvalidation = `A close below ${swingLow.toLocaleString()} with no reclaim = no long setup — keep waiting.`;
  }

  // --- Risk block: 1% risk on a $10,000 paper account, no leverage ---
  const stopDistancePct = direction === "Watch" || entryMid <= 0 ? 0 : Math.abs(entryMid - stop) / entryMid;
  let positionSizeUsd = stopDistancePct > 0 ? SIGNAL_RISK_USD / stopDistancePct : 0;
  let positionSizeCapped = false;
  if (positionSizeUsd > SIGNAL_ACCOUNT_USD) {
    positionSizeUsd = SIGNAL_ACCOUNT_USD;
    positionSizeCapped = true;
  }
  const qty = entryMid > 0 ? positionSizeUsd / entryMid : 0;

  // Score reasoning, component by component.
  reasoning.push(
    `Score ${breakdown.total}/100 — Trend ${breakdown.trend}/30, Candle/SMC ${breakdown.candle}/25, Flow ${breakdown.flow}/20 (volume proxy), Funding/OI ${breakdown.funding}/15${fundingLive ? " (LIVE futures)" : " (proxy)"}, Volatility ${breakdown.volatility}/10.`,
  );
  reasoning.push(`Last candle: ${pattern}. ATR ${atrPct.toFixed(2)}% of price — ${atrPct > 5 ? "volatile, keep size small" : "calm enough for normal size"}.`);
  if (direction === "Watch" && killBlocked) reasoning.push("Kill-switch: at least one hard check failed — see the list below.");

  const source = opts?.source ?? "live-binance";
  return {
    id,
    symbol: coin.symbol,
    base: coin.base,
    name: coin.name,
    direction,
    strategy,
    timeframe: tf,
    score: breakdown.total,
    scoreAtPublish: breakdown.total,
    verdict: verdictFor(breakdown.total),
    breakdown,
    pattern,
    confidence: confidenceFor(breakdown.total, direction),
    entryLow: direction === "Watch" ? 0 : Math.max(0, entryMid - entryHalf),
    entryHigh: direction === "Watch" ? 0 : entryMid + entryHalf,
    entryMid,
    stop,
    stopNote,
    target1,
    target2,
    target1R,
    target2R,
    invalidation,
    invalidationNote,
    swingLow,
    swingHigh,
    atrValue,
    atrPct,
    riskUsd: SIGNAL_RISK_USD,
    positionSizeUsd,
    positionSizeCapped,
    qty,
    stopDistancePct,
    maxDailyLossUsd: SIGNAL_MAX_DAILY_LOSS_USD,
    reasoning,
    scenarioPrimary,
    scenarioAlternative,
    scenarioInvalidation,
    killBlocked,
    killReasons,
    fundingLive,
    fundingRate: opts?.fundingRate ?? null,
    source,
    candleNote:
      source === "live-coingecko"
        ? "Candles are daily OHLC from the CoinGecko fallback (Binance blocked from this connection) — the timeframe label is indicative, not true intraday candles."
        : source === "live-binance"
          ? `Live Binance ${tf} candles.`
          : "Cached/offline candles — levels may be stale.",
    publishedAt,
    priceAtPublish: price,
  };
}
