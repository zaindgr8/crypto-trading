"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { COINS, fetchAllPrices, fmtUsd } from "@/lib/crypto";

export default function Home() {
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchAllPrices()
      .then(setPrices)
      .catch(() => setPrices({}))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-4">
      {/* Hero */}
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
          <Link href="/analyser" className="rounded-xl bg-emerald-500 px-6 py-3 text-base font-bold text-zinc-950 shadow-lg shadow-emerald-500/30 transition-all hover:-translate-y-px hover:bg-emerald-400">
            Analyse a coin →
          </Link>
          <Link href="/paper" className="rounded-xl border border-zinc-700 bg-zinc-900 px-6 py-3 text-base font-semibold text-white shadow-md shadow-black/40 transition-all hover:-translate-y-px hover:bg-zinc-800">
            Try paper trading
          </Link>
        </div>
        <p className="mt-4 text-sm text-zinc-500">Research tool, not financial advice. Live prices from Binance, with a CoinGecko fallback.</p>
      </section>

      {/* Live ticker strip */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-400">Live prices</h2>
          <span className="text-xs text-zinc-500">{loading ? "Loading…" : "Binance public API"}</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {COINS.map((c) => (
            <Link key={c.symbol} href={`/analyser?coin=${c.symbol}`} className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 shadow-sm shadow-black/30 transition-all hover:-translate-y-0.5 hover:border-emerald-500/50 hover:shadow-md">
              <p className="text-sm font-bold text-white">
                {c.base} <span className="font-normal text-zinc-500">/ USDT</span>
              </p>
              <p className="mt-1 text-lg font-bold text-emerald-300">{prices[c.symbol] ? fmtUsd(prices[c.symbol], prices[c.symbol] < 10 ? 4 : 2) : "—"}</p>
              <p className="text-xs text-zinc-500">{c.name}</p>
            </Link>
          ))}
        </div>
      </section>

      {/* Three pillars */}
      <section className="grid gap-4 py-10 md:grid-cols-3">
        {[
          { title: "1 · Analyser", body: "A 0–100 score from real data — trend, candles, volume and risk — plus entry, stop, target and a kill-switch that says NO when conditions are dangerous.", href: "/analyser", cta: "Open the Analyser" },
          { title: "2 · Paper Trading", body: "$10,000 virtual USDT. Buy and sell at live prices, track P&L and trade history, reset anytime. Prove a strategy for 30 days before risking a dollar.", href: "/paper", cta: "Start paper trading" },
          { title: "3 · Copy Trading", body: "Follow three paper strategies — Trend + Whale, SMC Sniper, Grid / Funding. Their results are simulated paper results, clearly labelled. Copying copies risk too.", href: "/copy", cta: "See the leaders" },
        ].map((card) => (
          <div key={card.title} className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30 transition-all hover:-translate-y-1 hover:border-emerald-500/40 hover:shadow-lg">
            <h3 className="text-lg font-bold text-white">{card.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">{card.body}</p>
            <Link href={card.href} className="mt-4 inline-block text-sm font-semibold text-emerald-400 hover:text-emerald-300">
              {card.cta} →
            </Link>
          </div>
        ))}
      </section>

      {/* How it works */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
        <h2 className="text-xl font-bold text-white">How TradeMate works</h2>
        <ol className="mt-4 grid gap-3 text-sm leading-relaxed text-zinc-300 sm:grid-cols-4">
          <li><b className="text-white">1. Analyse.</b> Pick a coin, read the score and the reasons — never just the number.</li>
          <li><b className="text-white">2. Practise.</b> Paper-trade the idea with virtual money and a 0.1% paper fee.</li>
          <li><b className="text-white">3. Compare.</b> Check what the three paper strategies would do on the same coin.</li>
          <li><b className="text-white">4. Decide.</b> Only go live — elsewhere, with small size — after 30+ profitable paper days.</li>
        </ol>
        <p className="mt-4 text-xs text-zinc-500">
          Whale / on-chain flow in v1 is a public-data proxy (volume, taker-buy volume, price/volume divergence), not real
          wallet tracking — it is labelled as such on the Analyser page. Funding / open interest is also a proxy in v1.
        </p>
      </section>
      <div className="h-10" />
    </div>
  );
}
