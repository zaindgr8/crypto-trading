"use client";
import GetAccessButton from "@/components/GetAccessButton";
import { ACCESS_NOTE } from "@/lib/access";

// Landing page only (Zain, 2 Dec 2026): this page tells the user what they are
// getting. NO tool functionality lives here — no live analyser, no signals
// list, no paper portfolio, no live prices. Every tool sits behind Get Access
// (dummy sign-in for now, any details work) on its own page.

const FEATURES = [
  {
    title: "Analyser",
    body: "A 0–100 score for every major coin from live price, trend, candles, volume and risk — with entry, stop, target, and a kill-switch that says NO when conditions are dangerous. Live TradingView charts built in.",
  },
  {
    title: "Signals",
    body: "TradingView-Ideas-style trade ideas, generated from the live analyser score. Every idea carries an entry zone, stop, targets, an invalidation level, a scenario tree and a risk block — no signal without a stop.",
  },
  {
    title: "Paper Trading",
    body: "$10,000 of virtual USDT. Buy and sell at live prices, track P&L and trade history, reset anytime. Prove a strategy for 30 days before risking a dollar.",
  },
  {
    title: "Copy Trading",
    body: "Follow three paper strategies — Trend + Whale, SMC Sniper, Grid / Funding. Their results are simulated paper results, clearly labelled. Copying copies risk too.",
  },
  {
    title: "Top 3 + More Strategies",
    body: "The Top 3 approaches TradeMate is built on, prominent up front — plus all 9 other strategies in More Strategies, the six core skills, and the eight techniques that are filters, not secret hacks.",
  },
  {
    title: "Learn Hub",
    body: "Everything TradeMate has learnt so far, organised in one place: market structure, candles, psychology, on-chain and whales, macro and cycles, the people worth learning from, and the verified traders.",
  },
  {
    title: "Risk Calculator",
    body: "Account size, risk %, entry and stop in — position size, risk in dollars, R-multiples and your daily-loss cap out. Risk 1% by default, sized by the stop, never by feel.",
  },
  {
    title: "Live Market Data",
    body: "Live prices over Binance WebSocket, real Binance Futures funding and open interest, live stats, and large-trade flow — with a clear label whenever a feed falls back to a proxy.",
  },
];

const TOP3 = [
  {
    n: "1",
    name: "Trend + Whale Confirmation",
    meta: "BTC, ETH, SOL · 4H / Daily · R:R 1:2–1:4",
    body: "Trade with the trend and with smart money, never against them. Trend filter first, whale confirmation second, pullback or breakout-retest entry.",
  },
  {
    n: "2",
    name: "Liquidity Sweep + Smart Money Reversal",
    meta: "BTC, ETH · 1H / 4H · R:R 1:3–1:5",
    body: "A sweep below a swing low is not a reversal — the reclaim close is. Enter on the reclaim, stop beyond the sweep, target the opposing structure.",
  },
  {
    n: "3",
    name: "Funding Arbitrage + Grid in Range",
    meta: "Range markets · 1–3%/month target (untested)",
    body: "The most consistent, lowest-drawdown approach — for sideways markets only. Collect funding, grid the range, pause the moment a trend breaks out.",
  },
];

export default function Home() {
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
          with $10,000 of virtual money, follow a paper strategy, or copy one. Simple, honest, and built to learn on.
        </p>
        <div className="mt-8 flex justify-center">
          <GetAccessButton variant="hero" />
        </div>
        <p className="mt-3 text-sm font-medium text-emerald-300">{ACCESS_NOTE}</p>
        <p className="mt-1 text-xs text-zinc-500">Demo sign-in for now — any details work. Nothing is sent anywhere.</p>
        <p className="mt-4 text-sm text-zinc-500">
          Research tool, not financial advice. Paper / educational only — all signals are UNTESTED until backtested.
        </p>
      </section>

      <section>
        <h2 className="text-center text-2xl font-black text-white">What you&rsquo;re getting</h2>
        <p className="mx-auto mt-2 max-w-2xl text-center text-sm text-zinc-400">
          Everything below unlocks after Get Access. Sign in with any details — it takes ten seconds.
        </p>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30 transition-all hover:-translate-y-1 hover:border-emerald-500/40 hover:shadow-lg">
              <h3 className="text-lg font-bold text-white">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">{f.body}</p>
              <div className="mt-4">
                <GetAccessButton variant="text" />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-12">
        <h2 className="text-center text-2xl font-black text-white">The Top 3 strategies</h2>
        <p className="mx-auto mt-2 max-w-2xl text-center text-sm text-zinc-400">
          Chosen for win probability, risk/reward, and surviving crypto&rsquo;s 24/7 volatility. Scalping is deliberately
          not in the Top 3 — fees, noise and stress kill most scalpers.
        </p>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {TOP3.map((s) => (
            <div key={s.n} className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-lg font-black text-zinc-950">{s.n}</span>
                <h3 className="text-base font-bold leading-tight text-white">{s.name}</h3>
              </div>
              <p className="mt-3 text-xs font-semibold text-emerald-300">{s.meta}</p>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">{s.body}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-center text-sm text-zinc-500">
          Plus 9 more strategies, the six core skills and eight techniques in More Strategies — after sign-in.
        </p>
      </section>

      <section className="mt-12 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
        <h2 className="text-xl font-bold text-white">How it works</h2>
        <ol className="mt-4 grid gap-3 text-sm leading-relaxed text-zinc-300 sm:grid-cols-4">
          <li><b className="text-white">1. Get Access.</b> Sign in with any details — free for now, real accounts coming soon.</li>
          <li><b className="text-white">2. Analyse.</b> Pick a coin, read the score and the reasons — never just the number.</li>
          <li><b className="text-white">3. Practise.</b> Paper-trade the idea with virtual money and a 0.1% paper fee.</li>
          <li><b className="text-white">4. Decide.</b> Only go live — elsewhere, with small size — after 30+ profitable paper days.</li>
        </ol>
      </section>

      <section className="mt-12 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-6 text-center">
        <h2 className="text-2xl font-black text-white">Free for now</h2>
        <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-zinc-300">
          Every feature on this page is free while TradeMate is open. Get Access today with any details — paid plans,
          if they come, will only ever charge for what has already been proven on paper.
        </p>
        <div className="mt-5 flex justify-center">
          <GetAccessButton variant="hero" />
        </div>
        <p className="mt-3 text-xs text-zinc-500">
          Paper / educational only — not financial advice. No live trading, no leverage, no API keys. All signals are
          UNTESTED until backtested over 20+ trades and paper-traded for 30+ days.
        </p>
      </section>
      <div className="h-10" />
    </div>
  );
}
