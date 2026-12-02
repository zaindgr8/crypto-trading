"use client";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import RequireAuth from "@/components/RequireAuth";
import Link from "next/link";
import RiskCalculator from "@/components/RiskCalculator";
import ScoreGauge from "@/components/ScoreGauge";
import ScoreBar from "@/components/ScoreBar";
import {
  COINS,
  PAPER_FEE_PCT,
  PAPER_KEY,
  STARTING_CASH,
  emptyPaper,
  fetchKlines,
  fetchTicker,
  fmtPct,
  fmtUsd,
  verdictFor,
  type PaperState,
} from "@/lib/crypto";
import { fetchFunding, useLiveTickers } from "@/lib/live";
import {
  SIGNAL_ACCOUNT_USD,
  SIGNAL_RISK_USD,
  SIGNAL_WATCHLIST_KEY,
  STRATEGY_LABELS,
  buildSignal,
  evaluateStatus,
  timeframeLabel,
  type Signal,
  type SignalStatus,
  type WatchlistEntry,
} from "@/lib/signals";

const INTERVALS = [
  { value: "1h", label: "1H" },
  { value: "4h", label: "4H" },
  { value: "1d", label: "Daily" },
];

function priceDigits(p: number) {
  return p < 10 ? 4 : 2;
}
function fmtP(p: number) {
  return p > 0 ? fmtUsd(p, priceDigits(p)) : "—";
}

function statusPill(status: SignalStatus) {
  const map: Record<SignalStatus, string> = {
    Active: "bg-emerald-500/15 text-emerald-300",
    Watching: "bg-zinc-500/15 text-zinc-300",
    Invalidated: "bg-amber-500/15 text-amber-300",
    "Target hit": "bg-emerald-500/15 text-emerald-300",
    "Stopped out": "bg-red-500/15 text-red-300",
  };
  return `rounded-full px-2.5 py-1 text-xs font-bold ${map[status]}`;
}

function directionPill(d: string) {
  const map: Record<string, string> = {
    Long: "bg-emerald-500 text-zinc-950",
    Short: "bg-red-500 text-white",
    Range: "bg-amber-400 text-zinc-950",
    Watch: "bg-zinc-700 text-zinc-200",
  };
  return `rounded-full px-2.5 py-1 text-xs font-bold ${map[d] ?? "bg-zinc-700 text-zinc-200"}`;
}

function loadWatchlist(): WatchlistEntry[] {
  try {
    return JSON.parse(localStorage.getItem(SIGNAL_WATCHLIST_KEY) ?? "[]") as WatchlistEntry[];
  } catch {
    return [];
  }
}

function loadPaper(): PaperState {
  try {
    const raw = localStorage.getItem(PAPER_KEY);
    if (raw) return JSON.parse(raw) as PaperState;
  } catch {
    // fall through
  }
  return emptyPaper();
}

function SignalsInner() {
  const [tfInterval, setTfInterval] = useState("4h");
  const [signals, setSignals] = useState<Signal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [generatedAt, setGeneratedAt] = useState<Date | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [fCoin, setFCoin] = useState("All");
  const [fStrategy, setFStrategy] = useState("All");
  const [fDirection, setFDirection] = useState("All");
  const [fStatus, setFStatus] = useState("All");
  const [msg, setMsg] = useState("");
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>([]);
  const [now, setNow] = useState(Date.now());
  const detailRef = useRef<HTMLDivElement | null>(null);

  const { ticks, status: liveStatus } = useLiveTickers();

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    setWatchlist(loadWatchlist());
  }, []);

  const livePriceFor = useCallback(
    (s: Signal) => ticks[s.symbol]?.price ?? s.priceAtPublish,
    [ticks],
  );

  const statusFor = useCallback(
    (s: Signal) => evaluateStatus(s, livePriceFor(s)),
    [livePriceFor],
  );

  const load = useCallback(async (iv: string) => {
    setLoading(true);
    setError("");
    try {
      const built = await Promise.all(
        COINS.map(async (coin) => {
          const [t, k, f] = await Promise.all([
            fetchTicker(coin.symbol),
            fetchKlines(coin.symbol, iv, 200),
            fetchFunding(coin.symbol),
          ]);
          const source = t.source === "live-binance" && k.source === "live-binance" ? "live-binance" : "live-coingecko";
          return buildSignal(coin, t.ticker, k.klines, iv, {
            fundingRate: f.source === "live-futures" ? f.fundingRate : null,
            fundingLive: f.source === "live-futures",
            source,
          });
        }),
      );
      const ok = built.filter((s): s is Signal => s !== null);
      if (ok.length === 0) throw new Error("No signals could be generated.");
      setSignals(ok);
      setGeneratedAt(new Date());
      setSelectedId((prev) => prev ?? ok.filter((s) => s.direction !== "Watch").sort((a, b) => b.score - a.score)[0]?.id ?? ok[0]?.id ?? null);
    } catch {
      setError("Live data could not be loaded from Binance or CoinGecko. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(tfInterval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tfInterval]);

  const selected = signals.find((s) => s.id === selectedId) ?? null;

  const openDetail = (id: string) => {
    setSelectedId(id);
    setTimeout(() => detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  // --- Paper-trade / watchlist actions ---
  function paperTrade(s: Signal) {
    const livePrice = livePriceFor(s);
    if (!livePrice || livePrice <= 0) {
      setMsg("Live price not loaded yet — wait a second and try again.");
      return;
    }
    if (s.direction === "Long") {
      // Real paper BUY, sized by the signal's risk block (1% risk, no leverage).
      const state = loadPaper();
      const usd = Math.min(s.positionSizeUsd, state.cash / (1 + PAPER_FEE_PCT));
      if (usd <= 0) {
        setMsg(`Not enough paper cash — you have ${fmtUsd(state.cash)}. Reset the paper portfolio to start again.`);
        return;
      }
      const fee = usd * PAPER_FEE_PCT;
      const qty = usd / livePrice;
      const next: PaperState = JSON.parse(JSON.stringify(state)) as PaperState;
      const h = next.holdings[s.symbol] ?? { qty: 0, avgCost: 0 };
      h.avgCost = (h.qty * h.avgCost + qty * livePrice) / (h.qty + qty);
      h.qty += qty;
      next.holdings[s.symbol] = h;
      next.cash -= usd + fee;
      next.trades.unshift({
        id: `${Date.now()}`,
        time: Date.now(),
        symbol: s.symbol,
        side: "BUY",
        qty,
        price: livePrice,
        fee,
        total: usd,
        source: `signal:${s.strategy}`,
      });
      next.equityHistory = [...next.equityHistory.slice(-100), { t: Date.now(), value: next.cash + qty * livePrice }];
      localStorage.setItem(PAPER_KEY, JSON.stringify(next));
      setMsg(
        `Paper-bought ${qty.toFixed(6)} ${s.base} at ${fmtP(livePrice)} (${fmtUsd(usd)} + ${fmtUsd(fee)} fee) — stop ${fmtP(s.stop)}, TP1 ${fmtP(s.target1)}. Paper only, no real money.`,
      );
      return;
    }
    // Short / Range / Watch: the paper portfolio is long-only, so record it on
    // the paper watchlist with its entry/stop/targets instead of a second engine.
    const entry: WatchlistEntry = {
      id: `${Date.now()}`,
      signalId: s.id,
      symbol: s.symbol,
      base: s.base,
      direction: s.direction,
      strategy: s.strategy,
      timeframe: s.timeframe,
      entryLow: s.entryLow,
      entryHigh: s.entryHigh,
      entryMid: s.entryMid,
      stop: s.stop,
      target1: s.target1,
      target2: s.target2,
      scoreAtPublish: s.scoreAtPublish,
      priceAtPublish: s.priceAtPublish,
      addedAt: Date.now(),
      paperTradeId: null,
      note:
        s.direction === "Short"
          ? "Short idea — paper portfolio is long-only, so this is tracked on the watchlist, not bought."
          : s.direction === "Range"
            ? "Range / grid idea — tracked on the watchlist; grid buys/sells happen inside the range."
            : "Watch idea — no trade yet; tracked until a setup forms.",
    };
    const next = [entry, ...watchlist];
    setWatchlist(next);
    localStorage.setItem(SIGNAL_WATCHLIST_KEY, JSON.stringify(next));
    setMsg(`Added ${s.base} (${s.direction} · ${STRATEGY_LABELS[s.strategy]}) to your paper watchlist with its entry, stop and targets.`);
  }

  function removeWatchlist(id: string) {
    const next = watchlist.filter((w) => w.id !== id);
    setWatchlist(next);
    localStorage.setItem(SIGNAL_WATCHLIST_KEY, JSON.stringify(next));
  }

  // --- Filters ---
  const filtered = signals.filter((s) => {
    if (fCoin !== "All" && s.symbol !== fCoin) return false;
    if (fStrategy !== "All" && s.strategy !== fStrategy) return false;
    if (fDirection !== "All" && s.direction !== fDirection) return false;
    if (fStatus !== "All" && statusFor(s).status !== fStatus) return false;
    return true;
  });
  const top = signals
    .filter((s) => s.direction !== "Watch" && s.score >= 70)
    .sort((a, b) => b.score - a.score);
  const activeCount = signals.filter((s) => statusFor(s).status === "Active").length;

  const selectCls =
    "rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm font-semibold text-white focus:border-emerald-500 focus:outline-none";

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-3xl font-black text-white">Signals</h1>
      <p className="mt-1 text-zinc-400">
        TradingView-Ideas-style trade ideas, generated from the live analyser score — every idea carries an entry zone,
        a stop, targets in R, and an invalidation level. No idea without a stop.
      </p>

      {/* Honesty banner */}
      <div className="mt-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm leading-relaxed text-amber-200 shadow-md shadow-black/30">
        <p className="font-bold">PAPER / EDUCATIONAL ONLY — NOT financial advice. No live trading, no leverage.</p>
        <p className="mt-1">
          All signals are <b>UNTESTED</b> — the Strategy Bible rules have not been backtested yet. Scores and levels are
          computed from live public data and change as the market changes. A signal is an idea to paper-trade and
          journal, not a recommendation to buy or sell.
        </p>
      </div>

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
          {liveStatus === "LIVE" ? "● LIVE — Binance WebSocket" : liveStatus === "RECONNECTING" ? "◐ RECONNECTING — REST polling (8s)" : "○ OFFLINE"}
        </span>
        <span className="text-zinc-500">
          {generatedAt ? `Signals generated ${generatedAt.toLocaleTimeString()} · status updates live from price` : "Generating…"}
          {` · ${signals.length} coins scanned · ${activeCount} active`}
        </span>
        <button
          onClick={() => load(tfInterval)}
          className="rounded-lg border border-zinc-700 px-3 py-1 font-semibold text-zinc-200 hover:bg-zinc-800"
        >
          Regenerate signals
        </button>
        <Link href="/paper" className="rounded-lg border border-emerald-500/50 px-3 py-1 font-semibold text-emerald-300 hover:bg-emerald-500/10">
          Paper portfolio →
        </Link>
      </div>

      {msg && <p className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200">{msg}</p>}
      {error && <p className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">{error}</p>}

      {/* Timeframe switch */}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <span className="text-sm font-bold text-zinc-300">Timeframe:</span>
        {INTERVALS.map((iv) => (
          <button
            key={iv.value}
            onClick={() => setTfInterval(iv.value)}
            className={`rounded-full border px-4 py-2 text-sm font-bold transition-all ${
              tfInterval === iv.value
                ? "border-emerald-400 bg-emerald-500 text-zinc-950 shadow-md shadow-emerald-500/30"
                : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:-translate-y-px hover:border-zinc-600 hover:text-white"
            }`}
          >
            {iv.label}
          </button>
        ))}
        <span className="text-xs text-zinc-500">Top 1 uses 4H/Daily · Top 2 uses 1H/4H · Top 3 is continuous in range.</span>
      </div>

      {loading && <p className="mt-8 text-zinc-400">Scanning all 10 coins for setups…</p>}

      {/* Risk calculator */}
      <div id="risk-calculator" className="mt-6 scroll-mt-24">
        <RiskCalculator />
        <p className="mt-2 text-xs text-zinc-500">
          Also explained in <Link href="/learn" className="text-emerald-400 underline">Learn §4 — Psychology &amp; Risk</Link> (position-size formula, R:R ≥ 1:2, daily 3-loss cap).
        </p>
      </div>

      {/* Top opportunities */}
      {!loading && top.length > 0 && (
        <section className="mt-6">
          <h2 className="text-lg font-bold text-white">Top opportunities <span className="text-sm font-normal text-zinc-500">— score ≥ 70, tradeable setups only</span></h2>
          <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {top.map((s) => {
              const st = statusFor(s);
              return (
                <button
                  key={s.id}
                  onClick={() => openDetail(s.id)}
                  className="rounded-2xl border border-emerald-500/40 bg-zinc-900/60 p-4 text-left shadow-lg shadow-black/40 transition-all hover:-translate-y-0.5 hover:border-emerald-400"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-white">{s.base} <span className="font-normal text-zinc-500">/ USDT · {s.timeframe}</span></p>
                    <span className={directionPill(s.direction)}>{s.direction}</span>
                  </div>
                  <p className="mt-1 text-sm text-zinc-400">{STRATEGY_LABELS[s.strategy]}</p>
                  <div className="mt-2 flex items-center justify-between">
                    <p className="text-2xl font-black text-emerald-300">{s.score}<span className="text-sm font-normal text-zinc-500">/100</span></p>
                    <span className={statusPill(st.status)}>{st.status}</span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-500">
                    Entry {fmtP(s.entryLow)} – {fmtP(s.entryHigh)} · Stop {fmtP(s.stop)} · TP1 {fmtP(s.target1)} ({s.target1R}R)
                  </p>
                  <p className="mt-2 text-xs font-semibold text-emerald-400">Read the full idea →</p>
                </button>
              );
            })}
          </div>
        </section>
      )}
      {!loading && top.length === 0 && signals.length > 0 && (
        <p className="mt-6 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 text-sm text-zinc-400">
          No top opportunities right now — no tradeable setup scored 70+. That is normal; waiting is a position. Check the full list below for Watching setups.
        </p>
      )}

      {/* Filters */}
      {!loading && signals.length > 0 && (
        <section className="mt-6">
          <h2 className="text-lg font-bold text-white">All opportunities <span className="text-sm font-normal text-zinc-500">— {filtered.length} of {signals.length} shown, ranked by score</span></h2>
          <div className="mt-3 flex flex-wrap gap-2">
            <select value={fCoin} onChange={(e) => setFCoin(e.target.value)} className={selectCls} aria-label="Filter by coin">
              <option value="All">All coins</option>
              {COINS.map((c) => (
                <option key={c.symbol} value={c.symbol}>{c.base}</option>
              ))}
            </select>
            <select value={fStrategy} onChange={(e) => setFStrategy(e.target.value)} className={selectCls} aria-label="Filter by strategy">
              <option value="All">All strategies</option>
              <option value="trend-whale">Trend + Whale</option>
              <option value="smc-sniper">Liquidity Sweep + SMC</option>
              <option value="grid-funding">Funding Arbitrage + Grid</option>
              <option value="none">No setup</option>
            </select>
            <select value={fDirection} onChange={(e) => setFDirection(e.target.value)} className={selectCls} aria-label="Filter by direction">
              <option value="All">All directions</option>
              <option value="Long">Long</option>
              <option value="Short">Short</option>
              <option value="Range">Range</option>
              <option value="Watch">Watch</option>
            </select>
            <select value={fStatus} onChange={(e) => setFStatus(e.target.value)} className={selectCls} aria-label="Filter by status">
              <option value="All">All statuses</option>
              <option value="Active">Active</option>
              <option value="Watching">Watching</option>
              <option value="Target hit">Target hit</option>
              <option value="Stopped out">Stopped out</option>
              <option value="Invalidated">Invalidated</option>
            </select>
          </div>

          <div className="mt-3 space-y-3">
            {[...filtered]
              .sort((a, b) => b.score - a.score)
              .map((s) => {
                const st = statusFor(s);
                const livePrice = livePriceFor(s);
                return (
                  <button
                    key={s.id}
                    onClick={() => openDetail(s.id)}
                    className={`block w-full rounded-2xl border bg-zinc-900/60 p-4 text-left shadow-md shadow-black/30 transition-all hover:-translate-y-0.5 hover:border-zinc-600 ${
                      selectedId === s.id ? "border-emerald-500/60" : "border-zinc-800"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold text-white">
                        {s.base} <span className="font-normal text-zinc-500">/ USDT · {s.name} · {s.timeframe}</span>
                      </p>
                      <div className="flex items-center gap-2">
                        <span className={directionPill(s.direction)}>{s.direction}</span>
                        <span className={statusPill(st.status)}>{st.status}</span>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                      <span className="text-zinc-400">{STRATEGY_LABELS[s.strategy]}</span>
                      <span className="font-black text-emerald-300">{s.score}/100 <span className="font-normal text-zinc-500">({s.confidence} confidence)</span></span>
                      <span className="text-zinc-400">Live {fmtP(livePrice)} <span className="text-zinc-500">(at publish {fmtP(s.priceAtPublish)})</span></span>
                    </div>
                    {s.direction !== "Watch" ? (
                      <p className="mt-1 text-xs text-zinc-500">
                        Entry zone {fmtP(s.entryLow)} – {fmtP(s.entryHigh)} · Stop {fmtP(s.stop)} · TP1 {fmtP(s.target1)} ({s.target1R}R) · TP2 {fmtP(s.target2)} ({s.target2R}R) · Invalidation {fmtP(s.invalidation)}
                      </p>
                    ) : (
                      <p className="mt-1 text-xs text-zinc-500">No trade yet — {s.invalidationNote}</p>
                    )}
                    <p className="mt-1 text-xs text-zinc-500">{st.note}</p>
                  </button>
                );
              })}
            {filtered.length === 0 && (
              <p className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 text-sm text-zinc-400">No signals match these filters — loosen a filter to see the rest.</p>
            )}
          </div>
        </section>
      )}

      {/* Signal detail — TradingView Ideas format */}
      {selected && (
        <section ref={detailRef} className="mt-8 scroll-mt-24 rounded-2xl border border-emerald-500/40 bg-zinc-900/60 p-5 shadow-lg shadow-black/40 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-sm text-zinc-400">{selected.name} / USDT · {selected.timeframe} · {STRATEGY_LABELS[selected.strategy]}</p>
              <h2 className="mt-1 text-2xl font-black text-white">
                {selected.base} — {selected.direction} idea
              </h2>
              <p className="mt-1 text-sm text-zinc-400">
                Published {new Date(selected.publishedAt).toLocaleString()} · score at publication {selected.scoreAtPublish}/100 ({verdictFor(selected.scoreAtPublish)}) · live price {fmtP(livePriceFor(selected))} vs {fmtP(selected.priceAtPublish)} at publish
              </p>
            </div>
            <ScoreGauge score={selected.score} verdict={selected.verdict} />
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <span className={directionPill(selected.direction)}>{selected.direction}</span>
            <span className={statusPill(statusFor(selected).status)}>{statusFor(selected).status}</span>
            <span className="rounded-full bg-zinc-800 px-2.5 py-1 text-xs font-bold text-zinc-200">{selected.confidence} confidence</span>
            {selected.killBlocked && <span className="rounded-full bg-red-500/15 px-2.5 py-1 text-xs font-bold text-red-300">Kill-switch blocked</span>}
            {selected.fundingLive && <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-300">Funding LIVE</span>}
          </div>

          {/* Key-levels map */}
          <div className="mt-6">
            <h3 className="font-bold text-white">Key-levels map</h3>
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              <div className="flex justify-between rounded-xl bg-zinc-950 p-3"><dt className="text-zinc-400">Entry zone</dt><dd className="font-bold text-white">{selected.direction === "Watch" ? "No entry — waiting" : `${fmtP(selected.entryLow)} – ${fmtP(selected.entryHigh)}`}</dd></div>
              <div className="flex justify-between rounded-xl bg-zinc-950 p-3"><dt className="text-zinc-400">Stop (invalidation)</dt><dd className="font-bold text-red-300">{fmtP(selected.stop)}</dd></div>
              <div className="flex justify-between rounded-xl bg-zinc-950 p-3"><dt className="text-zinc-400">Target 1</dt><dd className="font-bold text-emerald-300">{selected.target1 > 0 ? `${fmtP(selected.target1)} (${selected.target1R}R)` : "—"}</dd></div>
              <div className="flex justify-between rounded-xl bg-zinc-950 p-3"><dt className="text-zinc-400">Target 2</dt><dd className="font-bold text-emerald-300">{selected.target2 > 0 ? `${fmtP(selected.target2)} (${selected.target2R}R)` : "—"}</dd></div>
              <div className="flex justify-between rounded-xl bg-zinc-950 p-3"><dt className="text-zinc-400">Invalidation level</dt><dd className="font-bold text-amber-300">{fmtP(selected.invalidation)}</dd></div>
              <div className="flex justify-between rounded-xl bg-zinc-950 p-3"><dt className="text-zinc-400">Swing low / high (20 candles)</dt><dd className="font-bold text-white">{fmtP(selected.swingLow)} / {fmtP(selected.swingHigh)}</dd></div>
            </dl>
            <p className="mt-2 text-xs text-zinc-500">{selected.stopNote} {selected.invalidationNote}</p>
            <p className="mt-1 text-xs text-zinc-500">{selected.candleNote} ATR {selected.atrPct.toFixed(2)}% of price.</p>
          </div>

          {/* Scenario tree */}
          <div className="mt-6">
            <h3 className="font-bold text-white">Scenario tree</h3>
            <div className="mt-3 space-y-2 text-sm">
              <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-zinc-200"><b className="text-emerald-300">Primary —</b> {selected.scenarioPrimary}</p>
              <p className="rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-zinc-200"><b className="text-zinc-100">Alternative —</b> {selected.scenarioAlternative}</p>
              <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-zinc-200"><b className="text-red-300">Invalidation —</b> {selected.scenarioInvalidation}</p>
            </div>
          </div>

          {/* Risk block */}
          <div className="mt-6">
            <h3 className="font-bold text-white">Risk block — 1% rule, no leverage</h3>
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              <div className="flex justify-between rounded-xl bg-zinc-950 p-3"><dt className="text-zinc-400">Account (paper)</dt><dd className="font-bold text-white">{fmtUsd(SIGNAL_ACCOUNT_USD)}</dd></div>
              <div className="flex justify-between rounded-xl bg-zinc-950 p-3"><dt className="text-zinc-400">Risk per trade (1%)</dt><dd className="font-bold text-white">{fmtUsd(SIGNAL_RISK_USD)}</dd></div>
              <div className="flex justify-between rounded-xl bg-zinc-950 p-3"><dt className="text-zinc-400">Position size</dt><dd className="font-bold text-white">{selected.direction === "Watch" ? "—" : `${fmtUsd(selected.positionSizeUsd)} (${selected.qty.toFixed(6)} ${selected.base})`}</dd></div>
              <div className="flex justify-between rounded-xl bg-zinc-950 p-3"><dt className="text-zinc-400">Stop distance</dt><dd className="font-bold text-white">{selected.direction === "Watch" ? "—" : `${(selected.stopDistancePct * 100).toFixed(2)}%`}</dd></div>
            </dl>
            <p className="mt-2 text-xs text-zinc-500">
              Max daily loss {fmtUsd(selected.maxDailyLossUsd)} (3% of account) — stop trading for the day if hit. Size = $100 risk ÷ stop distance.
              {selected.positionSizeCapped ? " Position size was capped at the $10,000 account size." : ""}
            </p>
          </div>

          {/* Reasoning */}
          <div className="mt-6">
            <h3 className="font-bold text-white">Why this idea — the reasoning</h3>
            <ul className="mt-3 space-y-2 text-sm text-zinc-300">
              {selected.reasoning.map((r, i) => (
                <li key={i} className="flex gap-2"><span className="text-emerald-400">▸</span><span>{r}</span></li>
              ))}
            </ul>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <ScoreBar label="Trend / Momentum" value={selected.breakdown.trend} max={30} note="Price vs EMA 50/200, EMA alignment, RSI." />
              <ScoreBar label="Candle / SMC structure" value={selected.breakdown.candle} max={25} note={`Last candle: ${selected.pattern}.`} />
              <ScoreBar label="Volume / Flow proxy" value={selected.breakdown.flow} max={20} note="PROXY — volume and taker-buy volume, not real wallet tracking." />
              <ScoreBar label={selected.fundingLive ? "Funding / OI — LIVE" : "Funding / OI proxy"} value={selected.breakdown.funding} max={15} note={selected.fundingLive && selected.fundingRate !== null ? `LIVE — Binance Futures funding ${(selected.fundingRate * 100).toFixed(4)}% / 8h.` : "PROXY — futures endpoint blocked from this connection."} />
              <ScoreBar label="Volatility / Risk" value={selected.breakdown.volatility} max={10} note={`ATR ${selected.atrPct.toFixed(2)}% of price.`} />
            </div>
          </div>

          {/* Kill-switch */}
          {selected.killBlocked && (
            <div className="mt-6 rounded-xl border border-red-500/50 bg-red-500/15 p-4">
              <h3 className="font-bold text-red-200">⛔ Kill-switch — hard no-trade</h3>
              <ul className="mt-2 space-y-1 text-sm text-red-200">
                {selected.killReasons.map((k, i) => (
                  <li key={i}>✕ {k}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Status updates / journal */}
          <div className="mt-6">
            <h3 className="font-bold text-white">Status updates / journal</h3>
            <p className="mt-2 text-sm text-zinc-300">
              Published {new Date(selected.publishedAt).toLocaleString()} at {fmtP(selected.priceAtPublish)} (score {selected.scoreAtPublish}/100).
              Now {fmtP(livePriceFor(selected))} — {fmtPct(((livePriceFor(selected) - selected.priceAtPublish) / selected.priceAtPublish) * 100)} since publish.
              Status: <b>{statusFor(selected).status}</b> — {statusFor(selected).note}
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              What would invalidate it: {selected.invalidationNote} Updates are tracked here so outcomes can be judged against what actually happened — a good idea publishes updates, it does not disappear.
            </p>
          </div>

          {/* Paper-trade action */}
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              onClick={() => paperTrade(selected)}
              className="rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-zinc-950 shadow-lg shadow-emerald-500/30 transition-all hover:-translate-y-px hover:bg-emerald-400 active:scale-[0.98]"
            >
              {selected.direction === "Long" ? "Paper-trade this signal →" : "Add to paper watchlist →"}
            </button>
            <Link href={`/analyser?coin=${selected.symbol}`} className="rounded-xl border border-zinc-700 bg-zinc-900 px-5 py-3 text-sm font-semibold text-white hover:bg-zinc-800">
              Open in Analyser →
            </Link>
            <Link href="/paper" className="rounded-xl border border-zinc-700 bg-zinc-900 px-5 py-3 text-sm font-semibold text-white hover:bg-zinc-800">
              Paper portfolio →
            </Link>
          </div>
          <p className="mt-2 text-xs text-zinc-500">
            {selected.direction === "Long"
              ? "Paper-trade buys the signal size at the live price into your $10,000 paper portfolio (0.1% fee). Short and Range ideas are tracked on the watchlist below — the paper portfolio is long-only."
              : "The paper portfolio is long-only, so this idea is tracked on the watchlist with its entry, stop and targets — not bought."}
          </p>
        </section>
      )}

      {/* Paper watchlist / journal */}
      <section className="mt-8">
        <h2 className="text-lg font-bold text-white">Paper watchlist <span className="text-sm font-normal text-zinc-500">— Short / Range / Watch ideas you saved, with live status</span></h2>
        {watchlist.length === 0 ? (
          <p className="mt-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 text-sm text-zinc-400">
            Nothing saved yet. Open a Short, Range or Watch idea above and add it to the watchlist — its entry, stop and targets are recorded, and its status updates live from price.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {watchlist.map((w) => {
              const livePrice = ticks[w.symbol]?.price ?? w.priceAtPublish;
              const st = evaluateStatus(
                { direction: w.direction, stop: w.stop, target1: w.target1, target2: w.target2, invalidation: w.stop },
                livePrice,
              );
              return (
                <div key={w.id} className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-white">{w.base} · {w.direction} · {STRATEGY_LABELS[w.strategy]} · {w.timeframe}</p>
                    <div className="flex items-center gap-2">
                      <span className={statusPill(st.status)}>{st.status}</span>
                      <button onClick={() => removeWatchlist(w.id)} className="rounded-lg border border-zinc-700 px-2 py-1 text-xs font-bold text-zinc-300 hover:bg-zinc-800">Remove</button>
                    </div>
                  </div>
                  <p className="mt-1 text-zinc-400">
                    Entry {w.entryMid > 0 ? `${fmtP(w.entryLow)} – ${fmtP(w.entryHigh)}` : "—"} · Stop {fmtP(w.stop)} · TP1 {w.target1 > 0 ? fmtP(w.target1) : "—"} · TP2 {w.target2 > 0 ? fmtP(w.target2) : "—"} · Live {fmtP(livePrice)}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">Added {new Date(w.addedAt).toLocaleString()} · score at publish {w.scoreAtPublish}/100 · {w.note}</p>
                </div>
              );
            })}
          </div>
        )}
        <p className="mt-3 text-xs text-zinc-500">
          Paper-traded Long signals live in the <Link href="/paper" className="text-emerald-400 underline">paper portfolio</Link> (source “signal:…” in the trade log) — this watchlist is the journal for everything the long-only portfolio cannot buy.
        </p>
      </section>

      <div className="mt-8 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
        <h2 className="font-bold text-white">How signals are generated — no black box</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-400">
          <li>Every coin is scored 0–100 by the existing analyser (Trend 30 / Candle-SMC 25 / Flow 20 / Funding-OI 15 / Volatility 10) on live Binance candles, CoinGecko fallback where Binance is blocked.</li>
          <li>Top 1 (Trend + Whale): score ≥ 60 with price above EMA 50 and EMA 200 → Long. Score ≤ 30 with price below both EMAs → Short.</li>
          <li>Top 2 (Liquidity Sweep + SMC, BTC/ETH only): a candle that swept below the swing low (or above the high) and closed back inside → Long/Short. A sweep without a reclaim close is never a signal.</li>
          <li>Top 3 (Funding Arbitrage + Grid): score 45–60, calm 24h move and low ATR → Range idea; a close outside the range invalidates it.</li>
          <li>Levels are computed, not invented: entry zone = live price ± 0.25× ATR; stop = just beyond the swing low/high, or 1.5× ATR when the swing is too far; targets = 2R/3R (Top 1) or 3R/5R (Top 2). Kill-switch failures downgrade any idea to Watch.</li>
          <li>Risk block: 1% of a $10,000 paper account ($100) ÷ stop distance = position size. No leverage, ever.</li>
        </ul>
      </div>
      <div className="h-8" />
    </div>
  );
}

function SignalsPageInner() {
  return (
    <Suspense fallback={<p className="mx-auto max-w-6xl px-4 py-8 text-zinc-400">Loading signals…</p>}>
      <SignalsInner />
    </Suspense>
  );
}

export default function SignalsPage() {
  return (
    <RequireAuth>
      <SignalsPageInner />
    </RequireAuth>
  );
}
