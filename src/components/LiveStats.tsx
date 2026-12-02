"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { COINS, fmtPct, fmtUsd } from "@/lib/crypto";
import { agoLabel, fetchFunding, fetchMarketStats, regimeFromKlines, type FundingInfo, type MarketStats } from "@/lib/live";
import { fetchKlines } from "@/lib/crypto";
import { IconTrendDown, IconTrendUp } from "@/components/icons";

export type LiveCoinStat = { symbol: string; base: string; price: number; change24hPct: number };

function fmtCompact(n: number): string {
  if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  return fmtUsd(n, 0);
}

/** Market-wide live stats strip: market cap, dominance, Fear & Greed,
 *  real BTC/ETH funding, gainers/losers, regime. Every stat shows its
 *  source and an "updated Xs ago" stamp. */
export default function LiveStats({ coins }: { coins: LiveCoinStat[] }) {
  const [stats, setStats] = useState<MarketStats | null>(null);
  const [funding, setFunding] = useState<FundingInfo[]>([]);
  const [regime, setRegime] = useState<{ regime: string; reason: string } | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const [s, btc, eth] = await Promise.all([
        fetchMarketStats(),
        fetchFunding("BTCUSDT"),
        fetchFunding("ETHUSDT"),
      ]);
      if (cancelled) return;
      setStats(s);
      setFunding([btc, eth]);
      setUpdatedAt(Date.now());
      try {
        const k = await fetchKlines("BTCUSDT", "4h", 60);
        if (!cancelled) setRegime(regimeFromKlines(k.klines));
      } catch { /* regime stays null */ }
    };
    load();
    const id = setInterval(load, 60_000);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  const sorted = [...coins].sort((a, b) => b.change24hPct - a.change24hPct);
  const gainers = sorted.slice(0, 3);
  const losers = sorted.slice(-3).reverse();
  const fg = stats?.fearGreedValue;
  const mcapChange = stats?.totalMarketCapChange24hPct;

  return (
    <section className="card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="section-label flex items-center gap-2">
          <span className="live-dot" />
          Live market
        </h2>
        <span className="meta">
          {updatedAt ? `Updated ${agoLabel(updatedAt, now)}` : "Loading…"} · Sources: CoinGecko, Alternative.me, Binance Futures
        </span>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card-compact">
          <p className="stat-label">Total market cap</p>
          <p className="stat-value text-2xl">{stats?.totalMarketCapUsd ? fmtCompact(stats.totalMarketCapUsd) : "—"}</p>
          <p className={`stat-sub font-mono tabular-nums ${mcapChange !== null && mcapChange !== undefined ? (mcapChange >= 0 ? "text-up" : "text-down") : ""}`}>
            {mcapChange !== null && mcapChange !== undefined ? `${fmtPct(mcapChange)} / 24h` : "—"}
          </p>
        </div>
        <div className="card-compact">
          <p className="stat-label">BTC / ETH dominance</p>
          <p className="stat-value text-2xl">
            {stats?.btcDominance !== null && stats?.btcDominance !== undefined ? `${stats.btcDominance.toFixed(1)}%` : "—"}
            <span className="text-ink3"> / </span>
            {stats?.ethDominance !== null && stats?.ethDominance !== undefined ? `${stats.ethDominance.toFixed(1)}%` : "—"}
          </p>
          <p className="stat-sub">Share of total market cap · CoinGecko</p>
        </div>
        <div className="card-compact">
          <p className="stat-label">Fear &amp; Greed</p>
          <p className="stat-value text-2xl">{fg !== null && fg !== undefined ? `${fg}` : "—"}</p>
          <p className="stat-sub">
            {fg !== null && fg !== undefined ? `${stats?.fearGreedLabel ?? ""} · Alternative.me · 0 = extreme fear, 100 = extreme greed` : "Alternative.me"}
          </p>
        </div>
        <div className="card-compact">
          <p className="stat-label">Market regime (BTC 4h)</p>
          <p className="stat-value text-2xl">{regime?.regime ?? "—"}</p>
          <p className="stat-sub">{regime?.reason ?? "Computing from live candles…"}</p>
        </div>
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-3">
        <div className="card-compact">
          <p className="section-label">Real funding · Binance Futures</p>
          {funding.length === 0 ? (
            <p className="mt-2 text-sm text-ink2">Loading…</p>
          ) : (
            <ul className="mt-2 space-y-2 text-sm">
              {funding.map((f) => (
                <li key={f.symbol} className="flex justify-between gap-2">
                  <span className="font-medium text-ink">{f.symbol.replace("USDT", "")}</span>
                  {f.source === "live-futures" && f.fundingRate !== null ? (
                    <span className={`font-mono tabular-nums ${f.fundingRate >= 0 ? "text-up" : "text-down"}`}>
                      {(f.fundingRate * 100).toFixed(4)}% / 8h
                      {f.openInterestUsd ? ` · OI ${fmtCompact(f.openInterestUsd)}` : ""}
                    </span>
                  ) : (
                    <span className="text-warn">Futures blocked — proxy in Analyser</span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs leading-relaxed text-ink3">Positive = longs pay shorts. Very high funding = crowded longs.</p>
        </div>
        <div className="card-compact">
          <p className="section-label flex items-center gap-2">
            <IconTrendUp className="text-up" />
            Top gainers · 24h
          </p>
          <p className="mt-2 text-xs text-ink3">
            Full board with scores + TradingView charts:{" "}
            <Link href="/winners" className="font-medium text-accent-ink transition-colors duration-150 hover:text-ink">Winners →</Link>
          </p>
          <ul className="mt-2 space-y-2 text-sm">
            {gainers.map((g) => (
              <li key={g.symbol} className="flex justify-between gap-2">
                <Link href={`/analyser?coin=${g.symbol}`} className="font-medium text-ink transition-colors duration-150 hover:text-accent-ink">{g.base}</Link>
                <span className="font-mono tabular-nums text-up">{fmtPct(g.change24hPct)}</span>
              </li>
            ))}
            {gainers.length === 0 && <li className="text-ink3">Loading…</li>}
          </ul>
        </div>
        <div className="card-compact">
          <p className="section-label flex items-center gap-2">
            <IconTrendDown className="text-down" />
            Top losers · 24h
          </p>
          <ul className="mt-2 space-y-2 text-sm">
            {losers.map((g) => (
              <li key={g.symbol} className="flex justify-between gap-2">
                <Link href={`/analyser?coin=${g.symbol}`} className="font-medium text-ink transition-colors duration-150 hover:text-accent-ink">{g.base}</Link>
                <span className="font-mono tabular-nums text-down">{fmtPct(g.change24hPct)}</span>
              </li>
            ))}
            {losers.length === 0 && <li className="text-ink3">Loading…</li>}
          </ul>
        </div>
      </div>
    </section>
  );
}
