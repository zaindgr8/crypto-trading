"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import RequireAuth from "@/components/RequireAuth";
import TradingViewChart from "@/components/TradingViewChart";
import ScoreGauge from "@/components/ScoreGauge";
import {
  COINS,
  fetchKlines,
  fetchTicker,
  scoreCoin,
  verdictFor,
  fmtPct,
  fmtUsd,
  type ScoreBreakdown,
  type Ticker,
} from "@/lib/crypto";
import { agoLabel, fetchFunding, useLiveTickers, type FundingInfo } from "@/lib/live";

/* ============================================================================
 * DAILY WATCH SPEC (for the parent agent to set up as a daily cron — NOT
 * created here, no job was scheduled by this build):
 *
 *   Job: trademate-daily-winners-watch — daily ~07:00 Asia/Dubai.
 *   1. Check: for all 10 coins, the Binance 24h ticker (price, 24h % change,
 *      24h quote volume) + Binance Futures funding rate + the analyser score
 *      (same scorer as this page), plus the TradingView Ideas page for the
 *      day's #1 winner (tradingview.com/symbols/BINANCE-<SYM>USDT/ideas/)
 *      for any new high-engagement idea (top 2–3 by likes/comments).
 *   2. Record: append one dated row per day to
 *      ~/workspace/trading/daily-winners-log.md — date, #1 winner + %,
 *      #1 loser + %, top-3 winners with scores, funding extremes
 *      (|funding| > 0.05%/8h), and any new TradingView Ideas material.
 *      The log is the history this board alone cannot keep (it only shows
 *      right now). Over 30+ days it becomes the backtest base for
 *      "does yesterday's winner keep winning?".
 *   3. Alert Zain (report, do not trade): only when genuinely new —
 *      a coin up >15% in 24h (kill-switch territory), a funding extreme,
 *      a Top 3 winner whose score flipped to 60+ (or a winner whose score
 *      collapsed below 30 while still rising), or a new TradingView Idea
 *      with an entry/stop/target that matches a Top 3 rule. Silent otherwise.
 *   Why daily, not live alerts: a 24h winner is already a finished move —
 *   chasing it intraday is exactly the mistake this board warns against.
 * ========================================================================== */

type Row = {
  coin: (typeof COINS)[number];
  ticker: Ticker;
  score: ScoreBreakdown | null;
  funding: FundingInfo | null;
  pattern: string;
};

function tagFor(change: number): { label: string; cls: string } {
  if (change >= 2) return { label: "Winning", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40" };
  if (change <= -2) return { label: "Losing", cls: "bg-red-500/15 text-red-300 border-red-500/40" };
  return { label: "Flat", cls: "bg-zinc-500/15 text-zinc-300 border-zinc-500/40" };
}

/** Plain-language suggestion for a top-3 winner — never a buy recommendation. */
function suggestionFor(row: Row): string {
  const s = row.score?.total;
  const chg = row.ticker.change24hPct;
  if (s === null || s === undefined)
    return "Score still loading — do not act on the 24h move alone.";
  if (s >= 75)
    return `Up ${fmtPct(chg)} and score ${s} (Strong Buy) — the move agrees with the analyser. Still paper-only, still use a stop; a 24h winner can reverse.`;
  if (s >= 60)
    return `Up ${fmtPct(chg)} with score ${s} (Buy) — trend + whale setup, see the Analyser plan. Size at 1% risk, stop below the swing low.`;
  if (s >= 45)
    return `Up ${fmtPct(chg)} but score ${s} (Hold) — the rise is real, the setup is not clean yet. Watch it, don't chase it.`;
  return `Up ${fmtPct(chg)} today but score ${s} — chasing this is high risk. The move is ahead of the structure; wait for a pullback or skip it.`;
}

function strategyFor(score: number | null): string {
  if (score === null) return "—";
  if (score >= 60) return "Top 1 · Trend + Whale";
  if (score >= 45) return "Top 3 · Grid / Range";
  return "No Top 3 setup";
}

function WinnersInner() {
  const [rows, setRows] = useState<Row[]>([]);
  const [selected, setSelected] = useState("BTCUSDT");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [source, setSource] = useState("");
  const [now, setNow] = useState(Date.now());

  // Live prices: Binance WebSocket first, REST polling fallback.
  // NOTE: the miniTicker stream carries price/high/low/volume but NOT the
  // 24h % change — that comes from the REST 24h ticker below, so the
  // ranking never reads a zero from the socket.
  const { ticks, status: liveStatus } = useLiveTickers();

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(id);
  }, []);

  const load = useCallback(async () => {
    try {
      const results = await Promise.all(
        COINS.map(async (coin) => {
          const [t, k, f] = await Promise.all([
            fetchTicker(coin.symbol),
            fetchKlines(coin.symbol, "4h", 200),
            fetchFunding(coin.symbol),
          ]);
          const s = scoreCoin(k.klines, t.ticker, {
            fundingRate: f.source === "live-futures" ? f.fundingRate : null,
            fundingLive: f.source === "live-futures",
          });
          return {
            coin,
            ticker: t.ticker,
            score: s.breakdown,
            funding: f,
            pattern: s.pattern,
            src: t.source,
          };
        }),
      );
      setRows(results);
      setSource(results[0]?.src === "live-binance" ? "Binance (REST 24h ticker + WS live price)" : "CoinGecko fallback (Binance blocked)");
      setUpdatedAt(Date.now());
      setError("");
    } catch {
      setError("Live data could not be loaded from Binance or CoinGecko. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, 30_000); // re-rank every 30s
    return () => clearInterval(id);
  }, [load]);

  const sorted = [...rows].sort((a, b) => b.ticker.change24hPct - a.ticker.change24hPct);
  const top3 = sorted.slice(0, 3);
  const losers = sorted.slice(-3).reverse();
  const selectedRow = rows.find((r) => r.coin.symbol === selected) ?? sorted[0] ?? null;

  // Default the chart to the current #1 winner once data arrives.
  useEffect(() => {
    if (sorted.length > 0 && !rows.some((r) => r.coin.symbol === selected)) setSelected(sorted[0].coin.symbol);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows.length]);

  const livePrice = (sym: string) => ticks[sym]?.price;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-3xl font-black text-white">Winners — who&apos;s winning today</h1>
      <p className="mt-1 text-zinc-400">
        A strict eye on TradingView and the live market: every coin ranked by its 24h move, re-ranked every 30 seconds.
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-3 text-xs">
        <span
          className={`rounded-full px-3 py-1 font-bold ${
            liveStatus === "LIVE"
              ? "bg-emerald-500/15 text-emerald-300"
              : liveStatus === "RECONNECTING"
                ? "bg-amber-500/15 text-amber-300"
                : "bg-red-500/15 text-red-300"
          }`}
        >
          <span className="animate-pulse-dot mr-1.5 inline-block h-2 w-2 rounded-full bg-current align-middle" />
          {liveStatus === "LIVE" ? "● LIVE — Binance WebSocket" : liveStatus === "RECONNECTING" ? "◐ RECONNECTING — REST polling" : "○ OFFLINE"}
        </span>
        <span className="text-zinc-500">Source: {source || "Loading…"}</span>
        {updatedAt && <span className="text-zinc-500">Ranked {agoLabel(updatedAt, now)} · re-ranks every 30s</span>}
        <button onClick={() => { setLoading(true); load(); }} className="rounded-lg border border-zinc-700 px-3 py-1 font-semibold text-zinc-200 hover:bg-zinc-800">
          Refresh now
        </button>
      </div>

      <div className="mt-5 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm leading-relaxed text-amber-100">
        <b>What &ldquo;winning&rdquo; means here:</b> the highest 24h % change on live Binance data. That is a
        fact about the past 24 hours — <b>not a buy signal</b>. A coin can be up 20% today and still be a terrible
        entry: the move may already be over, the score may be low, and chasing it is how money is lost. Read the
        analyser verdict next to each winner before you even think about a paper trade. All signals UNTESTED · paper only · not financial advice.
      </div>

      {loading && <p className="mt-8 text-zinc-400">Loading live rankings…</p>}
      {error && <p className="mt-8 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">{error}</p>}

      {!loading && sorted.length > 0 && (
        <>
          {/* Top 3 winners — highlighted */}
          <h2 className="mt-8 text-lg font-bold text-white">🏆 Top 3 winners · 24h</h2>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            {top3.map((row, i) => {
              const tag = tagFor(row.ticker.change24hPct);
              const medal = ["🥇 #1", "🥈 #2", "🥉 #3"][i];
              const fundingLive = row.funding?.source === "live-futures" && row.funding.fundingRate !== null;
              return (
                <button
                  key={row.coin.symbol}
                  onClick={() => setSelected(row.coin.symbol)}
                  className={`rounded-2xl border p-4 text-left shadow-md shadow-black/30 transition-all hover:-translate-y-px ${
                    selected === row.coin.symbol ? "border-emerald-400 bg-emerald-500/10" : "border-zinc-800 bg-zinc-900/60 hover:border-zinc-600"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-amber-300">{medal}</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${tag.cls}`}>{tag.label}</span>
                  </div>
                  <p className="mt-2 text-xl font-black text-white">
                    {row.coin.base} <span className="text-sm font-normal text-zinc-400">{row.coin.name}</span>
                  </p>
                  <p className="text-2xl font-black text-emerald-400">{fmtPct(row.ticker.change24hPct)}</p>
                  <p className="text-sm text-zinc-300">{fmtUsd(livePrice(row.coin.symbol) ?? row.ticker.price, row.ticker.price < 10 ? 4 : 2)} · 24h vol {fmtUsd(row.ticker.quoteVolume24h, 0)}</p>
                  <p className="mt-1 text-xs text-zinc-500">
                    Funding {fundingLive ? `${(row.funding!.fundingRate! * 100).toFixed(4)}% / 8h (live)` : "proxy"} · Score{" "}
                    <b className="text-white">{row.score?.total ?? "—"}</b> · {row.score !== null ? verdictFor(row.score.total) : "—"} · {strategyFor(row.score?.total ?? null)}
                  </p>
                  <p className="mt-3 rounded-xl bg-zinc-950 p-3 text-xs leading-relaxed text-zinc-300">{suggestionFor(row)}</p>
                  <p className="mt-2 text-xs font-semibold text-emerald-300">Tap to see its TradingView chart ↓</p>
                </button>
              );
            })}
          </div>

          {/* Full ranking */}
          <h2 className="mt-8 text-lg font-bold text-white">Full ranking — all 10 coins · 24h</h2>
          <div className="mt-3 overflow-x-auto rounded-2xl border border-zinc-800 bg-zinc-900/60">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400">
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">Coin</th>
                  <th className="px-4 py-3">Live price</th>
                  <th className="px-4 py-3">24h change</th>
                  <th className="px-4 py-3">24h volume</th>
                  <th className="px-4 py-3">Funding / 8h</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Tag</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((row, i) => {
                  const tag = tagFor(row.ticker.change24hPct);
                  const fundingLive = row.funding?.source === "live-futures" && row.funding.fundingRate !== null;
                  return (
                    <tr
                      key={row.coin.symbol}
                      onClick={() => setSelected(row.coin.symbol)}
                      className={`cursor-pointer border-b border-zinc-800/60 hover:bg-zinc-800/60 ${selected === row.coin.symbol ? "bg-emerald-500/10" : ""}`}
                    >
                      <td className="px-4 py-2 font-black text-white">{i + 1}</td>
                      <td className="px-4 py-2 font-bold text-white">
                        {row.coin.base} <span className="font-normal text-zinc-500">{row.coin.name}</span>
                      </td>
                      <td className="px-4 py-2 text-white">{fmtUsd(livePrice(row.coin.symbol) ?? row.ticker.price, row.ticker.price < 10 ? 4 : 2)}</td>
                      <td className={`px-4 py-2 font-bold ${row.ticker.change24hPct >= 0 ? "text-emerald-400" : "text-red-400"}`}>{fmtPct(row.ticker.change24hPct)}</td>
                      <td className="px-4 py-2 text-zinc-300">{fmtUsd(row.ticker.quoteVolume24h, 0)}</td>
                      <td className="px-4 py-2 text-zinc-300">{fundingLive ? `${(row.funding!.fundingRate! * 100).toFixed(4)}%` : "proxy"}</td>
                      <td className="px-4 py-2 font-bold text-white">{row.score?.total ?? "—"}</td>
                      <td className="px-4 py-2"><span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${tag.cls}`}>{tag.label}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Losers — honest, not cherry-picked */}
          <h2 className="mt-8 text-lg font-bold text-white">▼ Bottom 3 — losing today</h2>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            {losers.map((row) => (
              <div key={row.coin.symbol} className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                <p className="font-black text-white">{row.coin.base} <span className="text-sm font-normal text-zinc-400">{row.coin.name}</span></p>
                <p className="text-xl font-black text-red-400">{fmtPct(row.ticker.change24hPct)}</p>
                <p className="mt-1 text-xs text-zinc-500">
                  Score {row.score?.total ?? "—"} · {row.score !== null ? verdictFor(row.score.total) : "—"} · {row.score !== null && row.score.total < 30 ? "Down hard and score is low — do not catch a falling knife." : "Down today — a weak coin is not automatically a buy either."}
                </p>
              </div>
            ))}
          </div>

          {/* TradingView eye — selected coin */}
          {selectedRow && (
            <div className="mt-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-white">
                  TradingView eye — {selectedRow.coin.base}/USDT {sorted[0]?.coin.symbol === selectedRow.coin.symbol ? "· today&apos;s #1 winner" : ""}
                </h2>
                <a
                  href={`https://www.tradingview.com/symbols/BINANCE-${selectedRow.coin.base}USDT/ideas/`}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-full border border-zinc-700 bg-zinc-900 px-4 py-2 text-sm font-bold text-white hover:bg-zinc-800"
                >
                  View {selectedRow.coin.base} Ideas on TradingView ↗
                </a>
              </div>
              <p className="mt-1 text-sm text-zinc-400">
                Chart by TradingView (BINANCE:{selectedRow.coin.symbol}, 4h). Score {selectedRow.score?.total ?? "—"} ·{" "}
                {selectedRow.score !== null ? verdictFor(selectedRow.score.total) : "—"} · {strategyFor(selectedRow.score?.total ?? null)} ·{" "}
                Last 4h candle: {selectedRow.pattern}. The Ideas link opens TradingView in a new tab — read what other
                traders are posting, but an idea with no entry, stop and target is not a trade.
              </p>
              <div className="mt-3">
                <TradingViewChart symbol={selectedRow.coin.symbol} />
              </div>
              <div className="mt-3 flex flex-wrap gap-3">
                <Link href={`/analyser?coin=${selectedRow.coin.symbol}`} className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-zinc-950 shadow-md shadow-emerald-500/25 hover:bg-emerald-400">
                  Full Analyser for {selectedRow.coin.base} →
                </Link>
                <Link href="/signals" className="rounded-xl border border-zinc-700 bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800">
                  See all Signals →
                </Link>
              </div>
            </div>
          )}
        </>
      )}
      <div className="h-8" />
    </div>
  );
}

export default function WinnersPage() {
  return (
    <RequireAuth>
      <WinnersInner />
    </RequireAuth>
  );
}
