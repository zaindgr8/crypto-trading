"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { COINS, fetchKlines, fetchTicker, fmtPct, fmtUsd, scoreCoin } from "@/lib/crypto";
import { useLiveTickers } from "@/lib/live";
import LiveStats from "@/components/LiveStats";
import GetAccessButton from "@/components/GetAccessButton";
import { ACCESS_NOTE } from "@/lib/access";

type LeaderSignal = { id: string; name: string; signal: "LONG" | "RANGE" | "WAIT"; reason: string; score: number };

export default function Home() {
  const { ticks, status } = useLiveTickers();
  const [leaders, setLeaders] = useState<LeaderSignal[]>([]);
  const [leaderUpdated, setLeaderUpdated] = useState<Date | null>(null);

  const coinStats = COINS.map((c) => {
    const t = ticks[c.symbol];
    return { symbol: c.symbol, base: c.base, price: t?.price ?? 0, change24hPct: t?.change24hPct ?? 0 };
  });

  // Live leader signals: re-evaluated from fresh BTC/ETH scores every 30s.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [btcT, btcK, ethT, ethK] = await Promise.all([
          fetchTicker("BTCUSDT"), fetchKlines("BTCUSDT", "4h", 200),
          fetchTicker("ETHUSDT"), fetchKlines("ETHUSDT", "4h", 200),
        ]);
        if (cancelled) return;
        const btc = scoreCoin(btcK.klines, btcT.ticker);
        const eth = scoreCoin(ethK.klines, ethT.ticker);
        const btcLast = btcK.klines[btcK.klines.length - 1];
        const swept = btcLast.low < btc.swingLow * 1.001 && btcLast.close > btc.swingLow;
        setLeaders([
          {
            id: "trend-whale", name: "Trend + Whale", score: btc.breakdown.total,
            signal: btc.breakdown.total >= 60 ? "LONG" : "WAIT",
            reason: btc.breakdown.total >= 60 ? `BTC score ${btc.breakdown.total} — trend + momentum aligned` : `BTC score ${btc.breakdown.total} — below 60, waiting for trend`,
          },
          {
            id: "smc-sniper", name: "SMC Sniper", score: btc.breakdown.total,
            signal: swept ? "LONG" : "WAIT",
            reason: swept ? "BTC swept below swing low and reclaimed it — sweep + reclaim" : "No sweep + reclaim on BTC 4h right now",
          },
          {
            id: "grid-funding", name: "Grid / Funding", score: eth.breakdown.total,
            signal: eth.breakdown.total >= 45 && eth.breakdown.total < 60 ? "RANGE" : "WAIT",
            reason: eth.breakdown.total >= 45 && eth.breakdown.total < 60
              ? `ETH score ${eth.breakdown.total} — in range, grid conditions`
              : `ETH score ${eth.breakdown.total} — ${eth.breakdown.total >= 60 ? "trending, grid paused" : "too weak, grid paused"}`,
          },
        ]);
        setLeaderUpdated(new Date());
      } catch { /* leaders stay empty; UI shows loading */ }
    };
    load();
    const id = setInterval(load, 30_000);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  const anyPrice = coinStats.some((c) => c.price > 0);

  return (
    <div className="mx-auto max-w-6xl px-4">
      <section className="animate-fade-up relative py-14 text-center sm:py-20">
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-0 -z-10 h-64 w-[42rem] max-w-full -translate-x-1/2 rounded-full bg-emerald-500/15 blur-3xl" />
        <p className="mx-auto inline-block rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
          Paper trading only · No real money · No leverage
        </p>
        <h1 className="mx-auto mt-5 max-w-3xl text-4xl font-black leading-tight tracking-tight text-white sm:text-6xl">
          Know the coin <span className="text-emerald-400">before</span> you trade it.
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-zinc-400">
          TradeMate scores every major coin 0–100 from live price, trend, candles and volume — then lets you practise
          with $10,000 of virtual money, or follow a paper strategy. Simple, honest, and built to learn on.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <GetAccessButton variant="hero" />
          <Link href="/analyser" className="rounded-xl border border-zinc-700 bg-zinc-900 px-6 py-3 text-base font-semibold text-white shadow-md shadow-black/40 transition-all hover:-translate-y-px hover:bg-zinc-800">
            Analyse a coin →
          </Link>
          <Link href="/paper" className="rounded-xl border border-zinc-700 bg-zinc-900 px-6 py-3 text-base font-semibold text-white shadow-md shadow-black/40 transition-all hover:-translate-y-px hover:bg-zinc-800">
            Try paper trading
          </Link>
        </div>
        <p className="mt-3 text-sm font-medium text-emerald-300">{ACCESS_NOTE}</p>
        <p className="mt-4 text-sm text-zinc-500">
          {status === "LIVE" ? "● LIVE — Binance WebSocket stream" : status === "RECONNECTING" ? "◐ Reconnecting — REST polling every 8s" : "○ Offline — cached prices"} · Research tool, not financial advice.
        </p>
      </section>

      <LiveStats coins={coinStats} />

      <section className="mt-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-400">Live prices — streaming</h2>
          <span className="text-xs text-zinc-500">{anyPrice ? "Prices update live, no reload needed" : "Loading…"}</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {COINS.map((c) => {
            const t = ticks[c.symbol];
            const up = (t?.change24hPct ?? 0) >= 0;
            return (
              <Link key={c.symbol} href={`/analyser?coin=${c.symbol}`} className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 shadow-sm shadow-black/30 transition-all hover:-translate-y-0.5 hover:border-emerald-500/50 hover:shadow-md">
                <p className="text-sm font-bold text-white">{c.base} <span className="font-normal text-zinc-500">/ USDT</span></p>
                <p className="mt-1 text-lg font-bold text-emerald-300">{t?.price ? fmtUsd(t.price, t.price < 10 ? 4 : 2) : "—"}</p>
                <p className={`text-xs font-semibold ${up ? "text-emerald-400" : "text-red-400"}`}>{t ? fmtPct(t.change24hPct) : "—"}</p>
                <p className="text-xs text-zinc-500">{c.name}</p>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="mt-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-400">Leaderboard — live signals today</h2>
          <span className="text-xs text-zinc-500">{leaderUpdated ? `Updated ${leaderUpdated.toLocaleTimeString()} · re-evaluates every 30s` : "Evaluating…"}</span>
        </div>
        <p className="mt-1 text-xs text-zinc-500">Live signal, not P&amp;L — these are simulated paper strategies. A LONG today does not mean a profit today.</p>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {leaders.length === 0 ? (
            <p className="text-sm text-zinc-400">Evaluating leaders from live BTC/ETH scores…</p>
          ) : leaders.map((l) => (
            <Link key={l.id} href="/copy" className="rounded-xl border border-zinc-800 bg-zinc-950 p-4 transition-all hover:-translate-y-0.5 hover:border-emerald-500/50">
              <div className="flex items-center justify-between">
                <p className="font-bold text-white">{l.name}</p>
                <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${l.signal === "LONG" ? "bg-emerald-500/15 text-emerald-300" : l.signal === "RANGE" ? "bg-amber-500/15 text-amber-300" : "bg-zinc-800 text-zinc-300"}`}>{l.signal}</span>
              </div>
              <p className="mt-1 text-sm text-zinc-400">{l.reason}</p>
              <p className="mt-2 text-xs text-zinc-500">Score {l.score} / 100 · SIMULATED · PAPER</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="grid gap-4 py-10 md:grid-cols-3">
        {[
          { title: "1 · Analyser", body: "A 0–100 score from real data — trend, candles, volume and risk — plus entry, stop, target and a kill-switch that says NO when conditions are dangerous.", href: "/analyser", cta: "Open the Analyser" },
          { title: "2 · Paper Trading", body: "$10,000 virtual USDT. Buy and sell at live prices, track P&L and trade history, reset anytime. Prove a strategy for 30 days before risking a dollar.", href: "/paper", cta: "Start paper trading" },
          { title: "3 · Copy Trading", body: "Follow three paper strategies — Trend + Whale, SMC Sniper, Grid / Funding. Their results are simulated paper results, clearly labelled. Copying copies risk too.", href: "/copy", cta: "See the leaders" },
        ].map((card) => (
          <div key={card.title} className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30 transition-all hover:-translate-y-1 hover:border-emerald-500/40 hover:shadow-lg">
            <h3 className="text-lg font-bold text-white">{card.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">{card.body}</p>
            <Link href={card.href} className="mt-4 inline-block text-sm font-semibold text-emerald-400 hover:text-emerald-300">{card.cta} →</Link>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
        <h2 className="text-xl font-bold text-white">How TradeMate works</h2>
        <ol className="mt-4 grid gap-3 text-sm leading-relaxed text-zinc-300 sm:grid-cols-4">
          <li><b className="text-white">1. Analyse.</b> Pick a coin, read the score and the reasons — never just the number.</li>
          <li><b className="text-white">2. Practise.</b> Paper-trade the idea with virtual money and a 0.1% paper fee.</li>
          <li><b className="text-white">3. Compare.</b> Check what the three paper strategies would do on the same coin.</li>
          <li><b className="text-white">4. Decide.</b> Only go live — elsewhere, with small size — after 30+ profitable paper days.</li>
        </ol>
        <p className="mt-4 text-xs text-zinc-500">
          Funding is now real Binance Futures funding where available, with a labelled proxy only when that endpoint is blocked. Whale flow is a
          large-exchange-trades proxy, not real wallet tracking — it is labelled as such on the Analyser page.
        </p>
      </section>
      <div className="h-10" />
    </div>
  );
}
