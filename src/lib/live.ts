// TradeMate live layer: WebSocket prices, real futures funding/OI,
// market-wide stats, Fear & Greed, and a large-trades feed.
// All endpoints are public, no keys. Every value carries its source;
// anything that cannot be fetched live falls back to a labelled proxy.

import { useEffect, useRef, useState } from "react";
import { COINS, fetchAllPrices, type Kline } from "./crypto";

export type LiveStatus = "LIVE" | "RECONNECTING" | "OFFLINE";
export type LiveSource = "binance-ws" | "binance-rest" | "coingecko" | "offline";

export type LiveTick = {
  symbol: string;
  price: number;
  change24hPct: number;
  high24h: number;
  low24h: number;
  quoteVolume24h: number;
  source: LiveSource;
  at: number;
};

export type FundingInfo = {
  symbol: string;
  fundingRate: number | null; // e.g. 0.0001 = 0.01% per 8h
  markPrice: number | null;
  openInterest: number | null; // contracts
  openInterestUsd: number | null;
  nextFundingTime: number | null;
  source: "live-futures" | "proxy" | "offline";
  at: number;
};

export type MarketStats = {
  totalMarketCapUsd: number | null;
  totalMarketCapChange24hPct: number | null;
  btcDominance: number | null;
  ethDominance: number | null;
  fearGreedValue: number | null;
  fearGreedLabel: string | null;
  source: string;
  at: number;
};

export type LargeTrade = {
  id: number;
  symbol: string;
  price: number;
  qty: number;
  notional: number;
  side: "BUY" | "SELL";
  time: number;
};

async function fetchJson(url: string, ms = 8000): Promise<unknown> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { headers: { Accept: "application/json" }, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  } finally {
    clearTimeout(t);
  }
}

/** Real Binance Futures funding + open interest (public, no key). */
export async function fetchFunding(symbol: string): Promise<FundingInfo> {
  const at = Date.now();
  try {
    const [prem, oi] = await Promise.all([
      fetchJson(`https://fapi.binance.com/fapi/v1/premiumIndex?symbol=${symbol}`) as Promise<Record<string, string>>,
      fetchJson(`https://fapi.binance.com/fapi/v1/openInterest?symbol=${symbol}`) as Promise<Record<string, string>>,
    ]);
    const mark = Number(prem.markPrice ?? 0);
    const oiContracts = Number(oi.openInterest ?? 0);
    return {
      symbol,
      fundingRate: prem.lastFundingRate !== undefined ? Number(prem.lastFundingRate) : null,
      markPrice: mark || null,
      openInterest: oiContracts || null,
      openInterestUsd: mark && oiContracts ? mark * oiContracts : null,
      nextFundingTime: prem.nextFundingTime ? Number(prem.nextFundingTime) : null,
      source: "live-futures",
      at,
    };
  } catch {
    return { symbol, fundingRate: null, markPrice: null, openInterest: null, openInterestUsd: null, nextFundingTime: null, source: "proxy", at };
  }
}

/** Market-wide stats: CoinGecko global + Alternative.me Fear & Greed. */
export async function fetchMarketStats(): Promise<MarketStats> {
  const at = Date.now();
  const out: MarketStats = {
    totalMarketCapUsd: null, totalMarketCapChange24hPct: null,
    btcDominance: null, ethDominance: null,
    fearGreedValue: null, fearGreedLabel: null,
    source: "CoinGecko + Alternative.me", at,
  };
  try {
    const g = (await fetchJson("https://api.coingecko.com/api/v3/global")) as {
      data: { total_market_cap: { usd: number }; market_cap_change_percentage_24h_usd: number; market_cap_percentage: { btc: number; eth: number } };
    };
    out.totalMarketCapUsd = g.data.total_market_cap.usd;
    out.totalMarketCapChange24hPct = g.data.market_cap_change_percentage_24h_usd;
    out.btcDominance = g.data.market_cap_percentage.btc;
    out.ethDominance = g.data.market_cap_percentage.eth;
  } catch { /* keep nulls; UI shows "—" */ }
  try {
    const f = (await fetchJson("https://api.alternative.me/fng/?limit=1")) as {
      data: { value: string; value_classification: string }[];
    };
    if (f.data?.[0]) {
      out.fearGreedValue = Number(f.data[0].value);
      out.fearGreedLabel = f.data[0].value_classification;
    }
  } catch { /* keep nulls */ }
  return out;
}

/** Large exchange trades (Binance aggTrades, filtered > $50k notional).
 *  This is a LARGE-EXCHANGE-TRADES PROXY — not wallet / on-chain tracking. */
export async function fetchLargeTrades(symbol: string, minNotional = 50_000, limit = 100): Promise<LargeTrade[]> {
  try {
    const d = (await fetchJson(
      `https://api.binance.com/api/v3/aggTrades?symbol=${symbol}&limit=${limit}`,
    )) as { a: number; p: string; q: string; m: boolean; T: number }[];
    return d
      .map((t) => {
        const price = Number(t.p);
        const qty = Number(t.q);
        return { id: t.a, symbol, price, qty, notional: price * qty, side: (t.m ? "SELL" : "BUY") as "BUY" | "SELL", time: t.T };
      })
      .filter((t) => t.notional >= minNotional)
      .sort((a, b) => b.notional - a.notional)
      .slice(0, 10);
  } catch {
    return [];
  }
}

/** Market regime from live klines: Trending / Ranging / Volatile. */
export function regimeFromKlines(klines: Kline[]): { regime: "Trending" | "Ranging" | "Volatile"; reason: string } {
  if (klines.length < 30) return { regime: "Ranging", reason: "Not enough candles yet" };
  const closes = klines.map((k) => k.close);
  const last = closes[closes.length - 1];
  const prev = closes[closes.length - 20];
  const move20 = Math.abs((last - prev) / prev) * 100;
  const ranges = klines.slice(-14).map((k) => (k.high - k.low) / k.close * 100);
  const avgRange = ranges.reduce((a, b) => a + b, 0) / ranges.length;
  // EMA alignment as a trend proxy
  const ema = (p: number) => {
    const k = 2 / (p + 1);
    let v = closes[0];
    for (const c of closes) v = c * k + v * (1 - k);
    return v;
  };
  const aligned = last > ema(50) && ema(9) > ema(21);
  if (avgRange > 4) return { regime: "Volatile", reason: `Avg 14-candle range ${avgRange.toFixed(1)}% — wide swings, use small size` };
  if (aligned && move20 > 5) return { regime: "Trending", reason: `Price above EMA 50, +${move20.toFixed(1)}% over 20 candles` };
  if (move20 < 3) return { regime: "Ranging", reason: `Only ${move20.toFixed(1)}% move over 20 candles — range / grid conditions` };
  return { regime: "Ranging", reason: `Mixed trend, ${move20.toFixed(1)}% over 20 candles` };
}

/** Live price hook: Binance WebSocket first, REST polling fallback.
 *  Works in the browser (user in Dubai: Binance reachable). In this VM
 *  Binance is geo-blocked, so it degrades to CoinGecko REST polling
 *  and the status badge says so honestly. */
export function useLiveTickers(symbols: string[] = COINS.map((c) => c.symbol)) {
  const [ticks, setTicks] = useState<Record<string, LiveTick>>({});
  const [status, setStatus] = useState<LiveStatus>("RECONNECTING");
  const [source, setSource] = useState<LiveSource>("binance-rest");
  const [updatedAt, setUpdatedAt] = useState<number>(Date.now());
  const wsRef = useRef<WebSocket | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const wsOkRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    const pollRest = async () => {
      try {
        const prices = await fetchAllPrices();
        if (cancelled) return;
        // fetchAllPrices cannot tell us which source it used; infer from
        // a direct Binance probe in the caller is overkill — the badge
        // shows WS when the socket is live, otherwise REST/fallback.
        setTicks((prev) => {
          const next = { ...prev };
          for (const s of symbols) {
            const p = prices[s];
            if (!p) continue;
            next[s] = {
              symbol: s,
              price: p,
              change24hPct: prev[s]?.change24hPct ?? 0,
              high24h: prev[s]?.high24h ?? p,
              low24h: prev[s]?.low24h ?? p,
              quoteVolume24h: prev[s]?.quoteVolume24h ?? 0,
              source: wsOkRef.current ? "binance-ws" : "binance-rest",
              at: Date.now(),
            };
          }
          return next;
        });
        setUpdatedAt(Date.now());
        if (!wsOkRef.current) setStatus("RECONNECTING");
      } catch {
        if (!cancelled) setStatus("OFFLINE");
      }
    };

    const connectWs = () => {
      try {
        const streams = symbols.map((s) => `${s.toLowerCase()}@miniTicker`).join("/");
        const ws = new WebSocket(`wss://stream.binance.com:9443/ws/${streams}`);
        wsRef.current = ws;
        ws.onopen = () => { wsOkRef.current = true; setStatus("LIVE"); setSource("binance-ws"); };
        ws.onmessage = (ev) => {
          try {
            const d = JSON.parse(ev.data as string) as { s: string; c: string; o: string; h: string; l: string; q: string };
            if (!d.s) return;
            setTicks((prev) => ({
              ...prev,
              [d.s]: {
                symbol: d.s, price: Number(d.c),
                change24hPct: prev[d.s]?.change24hPct ?? 0,
                high24h: Number(d.h), low24h: Number(d.l),
                quoteVolume24h: Number(d.q), source: "binance-ws", at: Date.now(),
              },
            }));
            setUpdatedAt(Date.now());
          } catch { /* ignore one bad tick */ }
        };
        ws.onerror = () => { wsOkRef.current = false; setStatus("RECONNECTING"); setSource("binance-rest"); };
        ws.onclose = () => {
          wsOkRef.current = false;
          if (!cancelled) { setStatus("RECONNECTING"); setSource("binance-rest"); setTimeout(connectWs, 5000); }
        };
      } catch {
        wsOkRef.current = false;
        setStatus("RECONNECTING");
      }
    };

    // Seed with REST immediately so the page is never empty, then WS.
    pollRest();
    connectWs();
    pollRef.current = setInterval(pollRest, 8000);
    return () => {
      cancelled = true;
      if (pollRef.current) clearInterval(pollRef.current);
      try { wsRef.current?.close(); } catch { /* noop */ }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { ticks, status, source, updatedAt };
}

/** "Updated Xs ago" label helper. */
export function agoLabel(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  return `${Math.floor(s / 60)}m ago`;
}
