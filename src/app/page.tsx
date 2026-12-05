"use client";
import { useEffect, useState } from "react";
import GetAccessButton from "@/components/GetAccessButton";
import ScoreGauge from "@/components/ScoreGauge";
import { ACCESS_NOTE } from "@/lib/access";
import {
  COINS,
  fetchKlines,
  fetchTicker,
  type DataSource,
  type Kline,
  type Ticker,
} from "@/lib/crypto";
import { buildSignal, STRATEGY_LABELS, type Signal } from "@/lib/signals";
import { fetchFunding } from "@/lib/live";

// Landing page only (Zain, 2 Dec 2026): this page tells the user what they are
// getting. NO tool functionality lives here — no signals list, no paper
// portfolio, no live prices. Every tool sits behind Get Access (real Supabase
// sign-in) on its own page.
//
// The hero preview is the one exception: it shows the live BTC 4H analyser
// signal (the same fetchTicker + fetchKlines + buildSignal path the Signals
// page uses), re-scored every 30s. While loading, or if the feeds are
// unreachable, it falls back to the static preview below — the page never
// shows a stale number as if it were live. (5 Dec 2026: the static $97,842
// preview was badly stale against a ~$44k market, so the preview went live.)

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
    n: "01",
    name: "Trend + Whale Confirmation",
    meta: "BTC, ETH, SOL · 4H / Daily · R:R 1:2–1:4",
    body: "Trade with the trend and with smart money, never against them. Trend filter first, whale confirmation second, pullback or breakout-retest entry.",
  },
  {
    n: "02",
    name: "Liquidity Sweep + Smart Money Reversal",
    meta: "BTC, ETH · 1H / 4H · R:R 1:3–1:5",
    body: "A sweep below a swing low is not a reversal — the reclaim close is. Enter on the reclaim, stop beyond the sweep, target the opposing structure.",
  },
  {
    n: "03",
    name: "Funding Arbitrage + Grid in Range",
    meta: "Range markets · 1–3%/month target (untested)",
    body: "The most consistent, lowest-drawdown approach — for sideways markets only. Collect funding, grid the range, pause the moment a trend breaks out.",
  },
];

const HOW_IT_WORKS = [
  { n: "01", title: "Get Access", body: "Create a free account — real accounts, secured by Supabase." },
  { n: "02", title: "Analyse", body: "Pick a coin, read the score and the reasons — never just the number." },
  { n: "03", title: "Practise", body: "Paper-trade the idea with virtual money and a 0.1% paper fee." },
  { n: "04", title: "Decide", body: "Only go live — elsewhere, with small size — after 30+ profitable paper days." },
];

// Static preview candles (y values; lower y = higher price). Up #4cc38a, down #e5484d.
const PREVIEW_CANDLES = [
  { o: 120, c: 100, h: 95, l: 128 },
  { o: 100, c: 88, h: 84, l: 106 },
  { o: 88, c: 104, h: 108, l: 82 },
  { o: 104, c: 92, h: 90, l: 110 },
  { o: 92, c: 78, h: 74, l: 98 },
  { o: 78, c: 96, h: 100, l: 72 },
  { o: 96, c: 82, h: 78, l: 102 },
  { o: 82, c: 66, h: 62, l: 88 },
  { o: 66, c: 80, h: 84, l: 60 },
  { o: 80, c: 62, h: 58, l: 86 },
  { o: 62, c: 48, h: 44, l: 68 },
  { o: 48, c: 60, h: 64, l: 42 },
  { o: 60, c: 44, h: 40, l: 66 },
  { o: 44, c: 34, h: 30, l: 50 },
];

function PreviewChart({ candles }: { candles: { o: number; c: number; h: number; l: number }[] }) {
  return (
    <svg viewBox="0 0 560 180" className="mt-4 h-44 w-full" role="img" aria-label="Preview candlestick chart">
      {[30, 70, 110, 150].map((y) => (
        <line key={y} x1="0" x2="560" y1={y} y2={y} stroke="rgb(237 237 237 / 0.08)" strokeWidth="1" />
      ))}
      {candles.map((c, i) => {
        const x = 20 + i * 38;
        const up = c.c < c.o;
        const colour = up ? "#4cc38a" : "#e5484d";
        const top = Math.min(c.o, c.c);
        const height = Math.max(2, Math.abs(c.o - c.c));
        return (
          <g key={i}>
            <line x1={x + 7} x2={x + 7} y1={c.h} y2={c.l} stroke={colour} strokeWidth="1.5" />
            <rect x={x} y={top} width="14" height={height} fill={colour} rx="1" />
          </g>
        );
      })}
    </svg>
  );
}

function PreviewRow({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 border-t border-line/60 py-2">
      <span className="text-sm text-ink3">{label}</span>
      <span className={`figure text-sm ${tone ?? ""}`}>{value}</span>
    </div>
  );
}

// Map live 4H klines onto the same 30..150 y-space the static preview uses.
function klinesToPreview(klines: Kline[]) {
  const last = klines.slice(-14);
  const lo = Math.min(...last.map((k) => k.low));
  const hi = Math.max(...last.map((k) => k.high));
  const span = hi - lo > 0 ? hi - lo : 1;
  const y = (p: number) => 150 - ((p - lo) / span) * 120;
  return last.map((k) => ({ o: y(k.open), c: y(k.close), h: y(k.high), l: y(k.low) }));
}

function fmtUsd(v: number, dp = 2): string {
  return `$${v.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;
}

// Live hero preview with a static fallback. Fetches nothing but the public
// BTC 4H signal — no account, no portfolio, no sign-in.
function HeroPreviewCard() {
  const [signal, setSignal] = useState<Signal | null>(null);
  const [ticker, setTicker] = useState<Ticker | null>(null);
  const [klines, setKlines] = useState<Kline[]>([]);
  const [source, setSource] = useState<DataSource>("offline");

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [t, k, f] = await Promise.all([
          fetchTicker("BTCUSDT"),
          fetchKlines("BTCUSDT", "4h", 200),
          fetchFunding("BTCUSDT"),
        ]);
        if (cancelled) return;
        const src: DataSource =
          t.source === "live-binance" && k.source === "live-binance"
            ? "live-binance"
            : t.source === "live-coingecko" || k.source === "live-coingecko"
              ? "live-coingecko"
              : "cached";
        const btc = COINS.find((c) => c.symbol === "BTCUSDT") ?? COINS[0];
        const s = buildSignal(btc, t.ticker, k.klines, "4h", {
          fundingRate: f.source === "live-futures" ? f.fundingRate : null,
          fundingLive: f.source === "live-futures",
          source: src,
        });
        setTicker(t.ticker);
        setKlines(k.klines);
        setSignal(s);
        setSource(src);
      } catch {
        // Feeds unreachable — keep the static preview; never present a
        // stale number as live.
      }
    };
    load();
    const id = setInterval(load, 30_000); // re-score every 30s, like the Analyser
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  const live = signal !== null && ticker !== null;
  const price = live && ticker ? ticker.price : 97842.1;
  const change24h = live && ticker ? ticker.change24hPct : 2.4;
  const score = live && signal ? signal.score : 72;
  const verdict = live && signal ? signal.verdict : "Watch";
  const entry = live && signal ? signal.entryMid : 96800;
  const stop = live && signal ? signal.stop : 94200;
  const target = live && signal ? signal.target2 : 102500;
  const signalText =
    live && signal ? `${signal.direction} — ${STRATEGY_LABELS[signal.strategy]}` : "";
  const sourceText =
    source === "live-binance" ? "Binance" : source === "live-coingecko" ? "CoinGecko" : "Cached";
  const candles = live && klines.length >= 14 ? klinesToPreview(klines) : PREVIEW_CANDLES;
  const up = change24h >= 0;
  const noTarget = live && target <= 0;

  return (
    <div>
      <div className="card">
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <p className="text-base font-medium text-ink">BTC / Bitcoin</p>
            <p className="meta mt-1">4H · Analyser{live ? " · Live" : ""}</p>
          </div>
          <p className="figure text-2xl">{fmtUsd(price)}</p>
        </div>
        <div className="mt-4 flex items-center gap-6">
          <ScoreGauge score={score} verdict={verdict} />
          <div className="space-y-1 text-sm">
            <p className="text-ink3">
              24h{" "}
              <span className={`font-mono tabular-nums ${up ? "text-up" : "text-down"}`}>
                {up ? "+" : ""}
                {change24h.toFixed(1)}%
              </span>
            </p>
            {live ? (
              <>
                <p className="text-ink3">
                  Signal <span className="font-medium text-ink">{signalText}</span>
                </p>
                <p className="text-ink3">
                  Source <span className="font-medium text-ink">{sourceText}</span>
                </p>
              </>
            ) : (
              <>
                <p className="text-ink3">
                  Trend <span className="font-medium text-ink">Up, above 200 SMA</span>
                </p>
                <p className="text-ink3">
                  Volume <span className="font-medium text-ink">Above average</span>
                </p>
              </>
            )}
          </div>
        </div>
        <PreviewChart candles={candles} />
        <div className="mt-2">
          <PreviewRow label="Entry" value={fmtUsd(entry, 0)} />
          <PreviewRow label="Stop" value={fmtUsd(stop, 0)} tone="text-down" />
          <PreviewRow label="Target" value={noTarget ? "—" : fmtUsd(target, 0)} tone={noTarget ? undefined : "text-up"} />
          <PreviewRow label="Score" value={`${score} / 100`} />
        </div>
      </div>
      <p className="meta mt-3">
        {live ? "Live preview — BTC 4H · full Analyser after sign-in" : "Preview — the Analyser, after sign-in"}
      </p>
    </div>
  );
}

export default function Home() {
  return (
    <div className="container-app">
      <section className="animate-fade-up grid gap-12 py-12 lg:grid-cols-2 lg:items-center lg:py-16">
        <div>
          <p className="meta">Paper trading only · No real money · No leverage</p>
          <h1 className="mt-4 text-4xl font-medium leading-[1.05] tracking-[-0.02em] text-ink sm:text-[56px]">
            Know the coin before you trade it.
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-ink2">
            TradeMate scores every major coin 0–100 from live price, trend, candles and volume — then lets you practise
            with $10,000 of virtual money, follow a paper strategy, or copy one. Simple, honest, and built to learn on.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <GetAccessButton variant="hero" />
            <a href="#strategies" className="btn-ghost">
              See the Top 3 strategies
            </a>
          </div>
          <p className="meta mt-6">{ACCESS_NOTE}</p>
          <p className="mt-4 text-sm text-ink3">
            Research tool, not financial advice. Paper / educational only — all signals are UNTESTED until backtested.
          </p>
        </div>

        <HeroPreviewCard />
      </section>

      <div className="space-y-16 pb-16">
        <section>
          <h2 className="section-title text-center text-2xl">What you&rsquo;re getting</h2>
          <p className="mx-auto mt-2 max-w-2xl text-center text-sm text-ink2">
            Everything below opens after Get Access. Create a free account — it takes ten seconds.
          </p>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {FEATURES.map((f) => (
              <div key={f.title} className="card">
                <h3 className="text-lg font-medium text-ink">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink2">{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="strategies">
          <h2 className="section-title text-center text-2xl">The Top 3 strategies</h2>
          <p className="mx-auto mt-2 max-w-2xl text-center text-sm text-ink2">
            Chosen for win probability, risk/reward, and surviving crypto&rsquo;s 24/7 volatility. Scalping is deliberately
            not in the Top 3 — fees, noise and stress kill most scalpers.
          </p>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {TOP3.map((s) => (
              <div key={s.n} className="card">
                <div className="flex items-center gap-3">
                  <span className="figure text-base text-accent-ink">{s.n}</span>
                  <h3 className="text-base font-medium leading-tight text-ink">{s.name}</h3>
                </div>
                <p className="meta mt-3">{s.meta}</p>
                <p className="mt-2 text-sm leading-relaxed text-ink2">{s.body}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-center text-sm text-ink3">
            Plus 9 more strategies, the six core skills and eight techniques in More Strategies — after sign-in.
          </p>
        </section>

        <section className="card">
          <h2 className="section-title">How it works</h2>
          <ol className="mt-4 grid gap-4 text-sm leading-relaxed text-ink2 sm:grid-cols-4">
            {HOW_IT_WORKS.map((s) => (
              <li key={s.n}>
                <p className="figure text-sm text-accent-ink">{s.n}</p>
                <p className="mt-1 font-medium text-ink">{s.title}</p>
                <p className="mt-1">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="card text-center">
          <h2 className="section-title text-2xl">Free for now</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-ink2">
            Every feature on this page is free while TradeMate is open. Get Access today with a free account — paid plans,
            if they come, will only ever charge for what has already been proven on paper.
          </p>
          <div className="mt-5 flex justify-center">
            <GetAccessButton variant="hero" />
          </div>
          <p className="mx-auto mt-4 max-w-xl text-xs leading-relaxed text-ink3">
            Paper / educational only — not financial advice. No live trading, no leverage, no API keys. All signals are
            UNTESTED until backtested over 20+ trades and paper-traded for 30+ days.
          </p>
        </section>
      </div>
    </div>
  );
}
