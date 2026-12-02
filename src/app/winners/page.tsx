"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import RequireAuth from "@/components/RequireAuth";
import TradingViewChart from "@/components/TradingViewChart";
import ScoreGauge from "@/components/ScoreGauge";
import { IconExternal } from "@/components/icons";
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
  if (change >= 2) return { label: "Winning", cls: "text-up" };
  if (change <= -2) return { label: "Losing", cls: "text-down" };
  return { label: "Flat", cls: "text-ink2" };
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
    <div className="container-app py-8">
      <h1 className="page-title">Winners — who&apos;s winning today</h1>
      <p className="mt-1 text-ink2">
        A strict eye on TradingView and the live market: every coin ranked by its 24h move, re-ranked every 30 seconds.
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <span className="live-line">
          <span className={liveStatus === "LIVE" ? "live-dot" : liveStatus === "RECONNECTING" ? "live-dot-warn" : "live-dot-down"} />
          {liveStatus === "LIVE" ? "Live — Binance WebSocket" : liveStatus === "RECONNECTING" ? "Reconnecting — REST polling" : "Offline"}
        </span>
        <span className="meta">Source: {source || "Loading…"}</span>
        {updatedAt && <span className="meta">Ranked {agoLabel(updatedAt, now)} · re-ranks every 30s</span>}
        <button onClick={() => { setLoading(true); load(); }} className="rounded-lg border border-line bg-raised px-3 py-1 text-sm font-medium text-ink transition-colors duration-150 hover:bg-card">
          Refresh now
        </button>
      </div>

      <div className="honesty mt-5">
        <p><strong>What &ldquo;winning&rdquo; means here:</strong> the highest 24h % change on live Binance data. That is a
        fact about the past 24 hours — <strong>not a buy signal</strong>. A coin can be up 20% today and still be a terrible
        entry: the move may already be over, the score may be low, and chasing it is how money is lost. Read the
        analyser verdict next to each winner before you even think about a paper trade. All signals UNTESTED · paper only · not financial advice.</p>
      </div>

      {loading && <p className="mt-8 text-ink2">Loading live rankings…</p>}
      {error && <p className="mt-8 rounded-xl border border-line bg-card p-4 text-sm text-down">{error}</p>}

      {!loading && sorted.length > 0 && (
        <>
          {/* Top 3 winners — highlighted */}
          <h2 className="section-title mt-8">Top 3 winners · 24h</h2>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            {top3.map((row, i) => {
              const tag = tagFor(row.ticker.change24hPct);
              const rank = ["01", "02", "03"][i];
              const fundingLive = row.funding?.source === "live-futures" && row.funding.fundingRate !== null;
              return (
                <button
                  key={row.coin.symbol}
                  onClick={() => setSelected(row.coin.symbol)}
                  className={`card text-left transition-colors duration-150 hover:bg-raised ${
                    selected === row.coin.symbol ? "bg-raised ring-1 ring-line" : ""
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-sm font-medium tabular-nums text-ink2">{rank}</span>
                    <span className={`font-mono text-xs font-medium ${tag.cls}`}>{tag.label}</span>
                  </div>
                  <p className="mt-2 text-xl font-medium text-ink">
                    {row.coin.base} <span className="text-sm font-normal text-ink3">{row.coin.name}</span>
                  </p>
                  <p className="font-mono text-2xl font-medium tabular-nums text-up">{fmtPct(row.ticker.change24hPct)}</p>
                  <p className="font-mono text-sm tabular-nums text-ink2">{fmtUsd(livePrice(row.coin.symbol) ?? row.ticker.price, row.ticker.price < 10 ? 4 : 2)} · 24h vol {fmtUsd(row.ticker.quoteVolume24h, 0)}</p>
                  <p className="meta mt-1">
                    Funding {fundingLive ? `${(row.funding!.fundingRate! * 100).toFixed(4)}% / 8h (live)` : "proxy"} · Score{" "}
                    <b className="font-medium text-ink">{row.score?.total ?? "—"}</b> · {row.score !== null ? verdictFor(row.score.total) : "—"} · {strategyFor(row.score?.total ?? null)}
                  </p>
                  <p className="mt-3 rounded-xl bg-deep p-3 text-xs leading-relaxed text-ink2">{suggestionFor(row)}</p>
                  <p className="meta mt-2">Select to see its TradingView chart</p>
                </button>
              );
            })}
          </div>

          {/* Full ranking */}
          <h2 className="section-title mt-8">Full ranking — all 10 coins · 24h</h2>
          <div className="mt-3 overflow-x-auto rounded-2xl border border-line bg-card">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="table-head">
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
                      className={`table-row cursor-pointer transition-colors duration-150 hover:bg-raised ${selected === row.coin.symbol ? "bg-raised" : ""}`}
                    >
                      <td className="px-4 py-2 font-mono font-medium tabular-nums text-ink">{i + 1}</td>
                      <td className="px-4 py-2 font-medium text-ink">
                        {row.coin.base} <span className="font-normal text-ink3">{row.coin.name}</span>
                      </td>
                      <td className="px-4 py-2 font-mono tabular-nums text-ink">{fmtUsd(livePrice(row.coin.symbol) ?? row.ticker.price, row.ticker.price < 10 ? 4 : 2)}</td>
                      <td className={`px-4 py-2 font-mono font-medium tabular-nums ${row.ticker.change24hPct >= 0 ? "text-up" : "text-down"}`}>{fmtPct(row.ticker.change24hPct)}</td>
                      <td className="px-4 py-2 font-mono tabular-nums text-ink2">{fmtUsd(row.ticker.quoteVolume24h, 0)}</td>
                      <td className="px-4 py-2 font-mono tabular-nums text-ink2">{fundingLive ? `${(row.funding!.fundingRate! * 100).toFixed(4)}%` : "proxy"}</td>
                      <td className="px-4 py-2 font-mono font-medium tabular-nums text-ink">{row.score?.total ?? "—"}</td>
                      <td className="px-4 py-2"><span className={`font-mono text-xs font-medium ${tag.cls}`}>{tag.label}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Losers — honest, not cherry-picked */}
          <h2 className="section-title mt-8">Bottom 3 — losing today</h2>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            {losers.map((row) => (
              <div key={row.coin.symbol} className="card-compact">
                <p className="font-medium text-ink">{row.coin.base} <span className="text-sm font-normal text-ink3">{row.coin.name}</span></p>
                <p className="font-mono text-xl font-medium tabular-nums text-down">{fmtPct(row.ticker.change24hPct)}</p>
                <p className="mt-1 text-xs text-ink3">
                  Score {row.score?.total ?? "—"} · {row.score !== null ? verdictFor(row.score.total) : "—"} · {row.score !== null && row.score.total < 30 ? "Down hard and score is low — do not catch a falling knife." : "Down today — a weak coin is not automatically a buy either."}
                </p>
              </div>
            ))}
          </div>

          {/* TradingView eye — selected coin */}
          {selectedRow && (
            <div className="mt-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="section-title">
                  TradingView eye — {selectedRow.coin.base}/USDT {sorted[0]?.coin.symbol === selectedRow.coin.symbol ? "· today&apos;s #1 winner" : ""}
                </h2>
                <a
                  href={`https://www.tradingview.com/symbols/BINANCE-${selectedRow.coin.base}USDT/ideas/`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-secondary"
                >
                  View {selectedRow.coin.base} Ideas on TradingView <IconExternal />
                </a>
              </div>
              <p className="mt-1 text-sm text-ink2">
                Chart by TradingView (BINANCE:{selectedRow.coin.symbol}, 4h). Score {selectedRow.score?.total ?? "—"} ·{" "}
                {selectedRow.score !== null ? verdictFor(selectedRow.score.total) : "—"} · {strategyFor(selectedRow.score?.total ?? null)} ·{" "}
                Last 4h candle: {selectedRow.pattern}. The Ideas link opens TradingView in a new tab — read what other
                traders are posting, but an idea with no entry, stop and target is not a trade.
              </p>
              <div className="mt-3">
                <TradingViewChart symbol={selectedRow.coin.symbol} />
              </div>
              <div className="mt-3 flex flex-wrap gap-3">
                <Link href={`/analyser?coin=${selectedRow.coin.symbol}`} className="btn-primary">
                  Full Analyser for {selectedRow.coin.base} →
                </Link>
                <Link href="/signals" className="btn-secondary">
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
