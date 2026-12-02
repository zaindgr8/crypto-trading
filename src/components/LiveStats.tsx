"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { COINS, fmtPct, fmtUsd } from "@/lib/crypto";
import { agoLabel, fetchFunding, fetchMarketStats, regimeFromKlines, type FundingInfo, type MarketStats } from "@/lib/live";
import { fetchKlines } from "@/lib/crypto";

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
  const fgColour = fg === null || fg === undefined ? "text-zinc-300" : fg >= 75 ? "text-red-400" : fg >= 55 ? "text-emerald-400" : fg >= 45 ? "text-amber-300" : fg >= 25 ? "text-orange-400" : "text-red-400";

  return (
    <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 shadow-md shadow-black/30 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-400">
          <span className="mr-2 inline-block h-2 w-2 animate-pulse-dot rounded-full bg-emerald-400 align-middle" />
          Live market
        </h2>
        <span className="text-xs text-zinc-500">
          {updatedAt ? `Updated ${agoLabel(updatedAt, now)}` : "Loading…"} · Sources: CoinGecko, Alternative.me, Binance Futures
        </span>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl bg-zinc-950 p-3">
          <p className="text-xs text-zinc-500">Total market cap</p>
          <p className="mt-0.5 text-lg font-black text-white">{stats?.totalMarketCapUsd ? fmtCompact(stats.totalMarketCapUsd) : "—"}</p>
          <p className={`text-xs font-semibold ${stats?.totalMarketCapChange24hPct !== null && (stats?.totalMarketCapChange24hPct ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"}`}>
            {stats?.totalMarketCapChange24hPct !== null && stats?.totalMarketCapChange24hPct !== undefined ? fmtPct(stats.totalMarketCapChange24hPct) + " / 24h" : "—"}
          </p>
        </div>
        <div className="rounded-xl bg-zinc-950 p-3">
          <p className="text-xs text-zinc-500">BTC / ETH dominance</p>
          <p className="mt-0.5 text-lg font-black text-white">
            {stats?.btcDominance !== null && stats?.btcDominance !== undefined ? `${stats.btcDominance.toFixed(1)}%` : "—"}
            <span className="text-zinc-500"> / </span>
            {stats?.ethDominance !== null && stats?.ethDominance !== undefined ? `${stats.ethDominance.toFixed(1)}%` : "—"}
          </p>
          <p className="text-xs text-zinc-500">Share of total market cap · CoinGecko</p>
        </div>
        <div className="rounded-xl bg-zinc-950 p-3">
          <p className="text-xs text-zinc-500">Fear &amp; Greed</p>
          <p className={`mt-0.5 text-lg font-black ${fgColour}`}>{fg !== null && fg !== undefined ? `${fg} · ${stats?.fearGreedLabel ?? ""}` : "—"}</p>
          <p className="text-xs text-zinc-500">Alternative.me · 0 = extreme fear, 100 = extreme greed</p>
        </div>
        <div className="rounded-xl bg-zinc-950 p-3">
          <p className="text-xs text-zinc-500">Market regime (BTC 4h)</p>
          <p className="mt-0.5 text-lg font-black text-white">{regime?.regime ?? "—"}</p>
          <p className="text-xs text-zinc-500">{regime?.reason ?? "Computing from live candles…"}</p>
        </div>
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-3">
        <div className="rounded-xl bg-zinc-950 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Real funding · Binance Futures</p>
          {funding.length === 0 ? (
            <p className="mt-1 text-sm text-zinc-400">Loading…</p>
          ) : (
            <ul className="mt-1 space-y-1 text-sm">
              {funding.map((f) => (
                <li key={f.symbol} className="flex justify-between gap-2">
                  <span className="font-bold text-white">{f.symbol.replace("USDT", "")}</span>
                  {f.source === "live-futures" && f.fundingRate !== null ? (
                    <span className={f.fundingRate >= 0 ? "text-emerald-300" : "text-red-300"}>
                      {(f.fundingRate * 100).toFixed(4)}% / 8h
                      {f.openInterestUsd ? ` · OI ${fmtCompact(f.openInterestUsd)}` : ""}
                    </span>
                  ) : (
                    <span className="text-amber-300">Futures blocked — proxy in Analyser</span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1 text-[11px] text-zinc-500">Positive = longs pay shorts. Very high funding = crowded longs.</p>
        </div>
        <div className="rounded-xl bg-zinc-950 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-400">▲ Top gainers · 24h</p>
          <p className="mt-1 text-[11px] text-zinc-500">
            Full board with scores + TradingView charts:{" "}
            <Link href="/winners" className="font-bold text-emerald-300 hover:text-emerald-200">Winners →</Link>
          </p>
          <ul className="mt-1 space-y-1 text-sm">
            {gainers.map((g) => (
              <li key={g.symbol} className="flex justify-between gap-2">
                <Link href={`/analyser?coin=${g.symbol}`} className="font-bold text-white hover:text-emerald-300">{g.base}</Link>
                <span className="text-emerald-300">{fmtPct(g.change24hPct)}</span>
              </li>
            ))}
            {gainers.length === 0 && <li className="text-zinc-500">Loading…</li>}
          </ul>
        </div>
        <div className="rounded-xl bg-zinc-950 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-red-400">▼ Top losers · 24h</p>
          <ul className="mt-1 space-y-1 text-sm">
            {losers.map((g) => (
              <li key={g.symbol} className="flex justify-between gap-2">
                <Link href={`/analyser?coin=${g.symbol}`} className="font-bold text-white hover:text-emerald-300">{g.base}</Link>
                <span className="text-red-300">{fmtPct(g.change24hPct)}</span>
              </li>
            ))}
            {losers.length === 0 && <li className="text-zinc-500">Loading…</li>}
          </ul>
        </div>
      </div>
    </section>
  );
}
