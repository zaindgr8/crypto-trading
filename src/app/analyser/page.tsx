"use client";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import RequireAuth from "@/components/RequireAuth";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import TradingViewChart from "@/components/TradingViewChart";
import ScoreBar from "@/components/ScoreBar";
import ScoreGauge from "@/components/ScoreGauge";
import Sparkline from "@/components/Sparkline";
import LargeTradesFeed from "@/components/LargeTradesFeed";
import { IconCheck, IconShield, IconX } from "@/components/icons";
import {
  COINS,
  fetchKlines,
  fetchTicker,
  killSwitch,
  scoreCoin,
  verdictFor,
  fmtPct,
  fmtUsd,
  type DataSource,
  type Kline,
  type ScoreBreakdown,
  type Ticker,
} from "@/lib/crypto";
import { agoLabel, fetchFunding, useLiveTickers, type FundingInfo } from "@/lib/live";

function AnalyserInner() {
  const search = useSearchParams();
  const [symbol, setSymbol] = useState("BTCUSDT");
  const [ticker, setTicker] = useState<Ticker | null>(null);
  const [breakdown, setBreakdown] = useState<ScoreBreakdown | null>(null);
  const [pattern, setPattern] = useState("");
  const [atrPct, setAtrPct] = useState(0);
  const [swingLow, setSwingLow] = useState(0);
  const [swingHigh, setSwingHigh] = useState(0);
  const [klines, setKlines] = useState<Kline[]>([]);
  const [source, setSource] = useState<DataSource>("live-binance");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [funding, setFunding] = useState<FundingInfo | null>(null);
  const [now, setNow] = useState(Date.now());
  const [liveCloses, setLiveCloses] = useState<number[]>([]);
  const prevScoreRef = useRef<number | null>(null);
  const [scoreDelta, setScoreDelta] = useState<number | null>(null);

  // Live price stream: WebSocket first, REST polling fallback.
  const { ticks, status: liveStatus, source: liveSource } = useLiveTickers();

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const c = search.get("coin");
    if (c && COINS.some((x) => x.symbol === c)) setSymbol(c);
  }, [search]);

  // Live tick for this coin updates the displayed price instantly.
  const liveTick = ticks[symbol];
  const displayPrice = liveTick?.price ?? ticker?.price ?? 0;
  const displayChange = ticker?.change24hPct ?? 0;

  // Append live ticks to the sparkline (last 30 closes).
  useEffect(() => {
    if (!liveTick) return;
    setLiveCloses((prev) => {
      const next = [...prev, liveTick.price];
      return next.slice(-30);
    });
  }, [liveTick?.price]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async (sym: string) => {
    setError("");
    try {
      const [t, k, f] = await Promise.all([fetchTicker(sym), fetchKlines(sym, "4h", 200), fetchFunding(sym)]);
      setTicker(t.ticker);
      setKlines(k.klines);
      setFunding(f);
      setSource(t.source === "live-binance" && k.source === "live-binance" ? "live-binance" : t.source === "live-coingecko" || k.source === "live-coingecko" ? "live-coingecko" : "cached");
      const s = scoreCoin(k.klines, t.ticker, {
        fundingRate: f.source === "live-futures" ? f.fundingRate : null,
        fundingLive: f.source === "live-futures",
      });
      if (prevScoreRef.current !== null) setScoreDelta(s.breakdown.total - prevScoreRef.current);
      prevScoreRef.current = s.breakdown.total;
      setBreakdown(s.breakdown);
      setPattern(s.pattern);
      setSwingLow(s.swingLow);
      setSwingHigh(s.swingHigh);
      setAtrPct(t.ticker.price > 0 ? (s.atrValue / t.ticker.price) * 100 : 0);
      setLiveCloses(k.klines.slice(-30).map((x) => x.close));
      setUpdatedAt(new Date());
    } catch {
      setError("Live data could not be loaded from Binance or CoinGecko. Check your connection and try again.");
      setSource("offline");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    load(symbol);
    const id = setInterval(() => load(symbol), 30_000); // re-score every 30s
    return () => clearInterval(id);
  }, [symbol, load]);

  const coin = COINS.find((c) => c.symbol === symbol) ?? COINS[0];
  const verdict = breakdown ? verdictFor(breakdown.total) : "Hold";
  const kills = ticker ? killSwitch(ticker, coin, atrPct) : [];
  const blocked = kills.some((k) => !k.passed);
  const up = displayChange >= 0;
  const entry = displayPrice;
  const stop = swingLow > 0 ? swingLow * 0.995 : 0;
  const risk = entry - stop;
  const target2 = entry + risk * 2;
  const target3 = entry + risk * 3;
  const fundingLive = funding?.source === "live-futures" && funding.fundingRate !== null;

  return (
    <div className="container-app py-8">
      <h1 className="page-title">Analyser</h1>
      <p className="mt-1 text-ink2">Live score from real market data — re-scored every 30 seconds. Read the reasons, not just the number.</p>

      <div className="segmented no-scrollbar mt-6 overflow-x-auto">
        {COINS.map((c) => (
          <button
            key={c.symbol}
            onClick={() => setSymbol(c.symbol)}
            className={`shrink-0 ${symbol === c.symbol ? "segmented-btn-active" : "segmented-btn"}`}
          >
            {c.base} <span className="text-ink3">{c.name}</span>
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <span className="live-line">
          <span className={liveStatus === "LIVE" ? "live-dot" : liveStatus === "RECONNECTING" ? "live-dot-warn" : "live-dot-down"} />
          {liveStatus === "LIVE"
            ? "Live — Binance WebSocket"
            : liveStatus === "RECONNECTING"
              ? "Reconnecting — REST polling (8s)"
              : "Offline — cached data"}
        </span>
        <span className="meta">
          {source === "live-binance" ? "REST: Binance" : source === "live-coingecko" ? "REST: CoinGecko fallback (Binance blocked)" : source === "cached" ? "REST: cached" : "REST: offline"}
          {liveSource === "coingecko" ? " · WS unavailable, CoinGecko fallback" : ""}
        </span>
        {updatedAt && <span className="meta">Score updated {agoLabel(updatedAt.getTime(), now)} · re-scores every 30s</span>}
        <button onClick={() => load(symbol)} className="rounded-lg border border-line bg-raised px-3 py-1 text-sm font-medium text-ink transition-colors duration-150 hover:bg-card">
          Refresh now
        </button>
      </div>

      {loading && <p className="mt-8 text-ink2">Loading live data for {coin.name}…</p>}
      {error && <p className="mt-8 rounded-xl border border-line bg-card p-4 text-sm text-down">{error}</p>}

      {ticker && breakdown && !loading && (
        <div className="mt-6 grid gap-4 lg:grid-cols-3">
          <div className="card lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-sm text-ink2">{coin.name} / USDT</p>
                <p className="mt-1 font-mono text-4xl font-medium tabular-nums text-ink">{fmtUsd(displayPrice, displayPrice < 10 ? 4 : 2)}</p>
                <p className={`mt-1 font-mono text-sm font-medium tabular-nums ${up ? "text-up" : "text-down"}`}>
                  {fmtPct(displayChange)} in 24h · High {fmtUsd(ticker.high24h, 2)} · Low {fmtUsd(ticker.low24h, 2)}
                </p>
                <p className="meta mt-1">
                  Live tick {liveTick ? `· stream ${liveTick.source === "binance-ws" ? "Binance WS" : "REST"}` : "· waiting for stream…"}
                  {scoreDelta !== null && scoreDelta !== 0 && (
                    <span className={scoreDelta > 0 ? "text-up" : "text-down"}>
                      {" "}· Score {scoreDelta > 0 ? "+" : ""}{scoreDelta} since last refresh
                    </span>
                  )}
                </p>
              </div>
              <ScoreGauge score={breakdown.total} verdict={verdict} />
            </div>

            <div className="mt-4">
              <p className="section-label mb-1">Live price — last 30 closes</p>
              <Sparkline closes={liveCloses} height={56} />
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <ScoreBar label="Trend / Momentum" value={breakdown.trend} max={30} note="Price vs EMA 50/200, EMA alignment, RSI." />
              <ScoreBar label="Candle / SMC structure" value={breakdown.candle} max={25} note={`Last 4h candle: ${pattern}.`} />
              <ScoreBar
                label="Volume / Flow proxy"
                value={breakdown.flow}
                max={20}
                note="PROXY — volume, taker-buy volume and price/volume divergence. See live large trades below — not real wallet tracking."
              />
              <ScoreBar
                label={fundingLive ? "Funding / OI — live" : "Funding / OI proxy"}
                value={breakdown.funding}
                max={15}
                note={
                  fundingLive
                    ? `Live — Binance Futures funding ${(funding!.fundingRate! * 100).toFixed(4)}% / 8h${funding!.openInterestUsd ? ` · OI ${fmtUsd(funding!.openInterestUsd, 0)}` : ""}.`
                    : "Proxy — futures endpoint blocked from this connection, inferred from the 24h move and volume. Not a live futures feed."
                }
              />
              <ScoreBar label="Volatility / Risk" value={breakdown.volatility} max={10} note={`ATR ${atrPct.toFixed(2)}% of price — lower is calmer.`} />
            </div>

            <p className="mt-5 rounded-xl bg-deep p-3 text-xs leading-relaxed text-ink3">
              How to read this: 75+ Strong Buy, 60–74 Buy, 45–59 Hold, 30–44 Avoid, under 30 Strong Avoid. The score is
              computed from live candles and real funding where available — it changes as the market changes. It is research, not a recommendation.
            </p>
          </div>

          <div className="space-y-4">
            <div className="card">
              <h2 className="section-label">Suggested long plan</h2>
              {breakdown.total >= 45 && risk > 0 ? (
                <dl className="mt-3 space-y-2 text-sm">
                  <div className="flex justify-between"><dt className="text-ink2">Entry (live price)</dt><dd className="font-mono font-medium tabular-nums text-ink">{fmtUsd(entry, 2)}</dd></div>
                  <div className="flex justify-between"><dt className="text-ink2">Stop (below swing low)</dt><dd className="font-mono font-medium tabular-nums text-down">{fmtUsd(stop, 2)}</dd></div>
                  <div className="flex justify-between"><dt className="text-ink2">Target 1 — 2R</dt><dd className="font-mono font-medium tabular-nums text-up">{fmtUsd(target2, 2)}</dd></div>
                  <div className="flex justify-between"><dt className="text-ink2">Target 2 — 3R</dt><dd className="font-mono font-medium tabular-nums text-up">{fmtUsd(target3, 2)}</dd></div>
                  <div className="flex justify-between"><dt className="text-ink2">Risk per coin</dt><dd className="font-mono font-medium tabular-nums text-ink">{fmtUsd(risk, 2)}</dd></div>
                </dl>
              ) : (
                <p className="mt-3 text-sm text-ink2">No long setup right now — score is below 45 or no clean swing low. Waiting is a position.</p>
              )}
              <p className="meta mt-3">Swing low {fmtUsd(swingLow, 2)} · swing high {fmtUsd(swingHigh, 2)} (last 20 × 4h candles).</p>
              <Link href="/paper" className="btn-primary mt-4 w-full">
                Paper-trade this idea →
              </Link>
            </div>

            <div className="card">
              <h2 className="section-label">Kill-switch</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {kills.map((k) => (
                  <li key={k.label} className="flex gap-2">
                    <span className={k.passed ? "text-up" : "text-down"}>{k.passed ? <IconCheck /> : <IconX />}</span>
                    <span>
                      <b className="font-medium text-ink">{k.label}:</b> <span className="text-ink2">{k.detail}</span>
                    </span>
                  </li>
                ))}
              </ul>
              {blocked ? (
                <p className="mt-3 flex gap-2 rounded-xl border border-line bg-deep p-3 text-sm text-ink2">
                  <span className="text-down"><IconShield /></span>
                  <span><b className="font-medium text-down">Hard no-trade</b> — at least one kill-switch check failed. Do not trade this coin right now.</span>
                </p>
              ) : (
                <p className="mt-3 flex gap-2 rounded-xl border border-line bg-deep p-3 text-sm text-ink2">
                  <span className="text-up"><IconCheck /></span>
                  <span><b className="font-medium text-up">Kill-switch clear</b> — no hard blocks right now. The score above still decides.</span>
                </p>
              )}
            </div>

            <LargeTradesFeed symbol={symbol} />
          </div>
        </div>
      )}

      <div className="mt-8">
        <h2 className="section-title mb-3">Chart — {coin.base}/USDT</h2>
        <TradingViewChart symbol={symbol} />
      </div>

      {klines.length > 0 && (
        <div className="mt-6 overflow-x-auto rounded-2xl border border-line bg-card">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr className="table-head">
                <th className="px-4 py-3">Last 4h candles</th>
                <th className="px-4 py-3">Open</th>
                <th className="px-4 py-3">High</th>
                <th className="px-4 py-3">Low</th>
                <th className="px-4 py-3">Close</th>
                <th className="px-4 py-3">Volume</th>
              </tr>
            </thead>
            <tbody>
              {klines.slice(-8).reverse().map((k) => (
                <tr key={k.time} className="table-row">
                  <td className="px-4 py-2 font-mono tabular-nums text-ink2">{new Date(k.time).toLocaleString()}</td>
                  <td className="px-4 py-2 font-mono tabular-nums text-ink">{fmtUsd(k.open, 2)}</td>
                  <td className="px-4 py-2 font-mono tabular-nums text-ink">{fmtUsd(k.high, 2)}</td>
                  <td className="px-4 py-2 font-mono tabular-nums text-ink">{fmtUsd(k.low, 2)}</td>
                  <td className={`px-4 py-2 font-mono font-medium tabular-nums ${k.close >= k.open ? "text-up" : "text-down"}`}>{fmtUsd(k.close, 2)}</td>
                  <td className="px-4 py-2 font-mono tabular-nums text-ink2">{k.volume.toLocaleString("en-US", { maximumFractionDigits: 0 })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="h-8" />
    </div>
  );
}

function AnalyserPageInner() {
  return (
    <Suspense fallback={<p className="container-app py-8 text-ink2">Loading analyser…</p>}>
      <AnalyserInner />
    </Suspense>
  );
}

export default function AnalyserPage() {
  return (
    <RequireAuth>
      <AnalyserPageInner />
    </RequireAuth>
  );
}
