"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import RequireAuth from "@/components/RequireAuth";
import Link from "next/link";
import { useLiveTickers, fetchFunding } from "@/lib/live";
import {
  COINS,
  COPY_KEY,
  LEADERS,
  PAPER_KEY,
  STARTING_CASH,
  PAPER_FEE_PCT,
  PAPER_PREFILL_KEY,
  emptyPaper,
  fetchKlines,
  fetchTicker,
  fmtPct,
  fmtUsd,
  futuresLiqPrice,
  futuresMarginUsed,
  futuresPnl,
  normalizePaper,
  portfolioValue,
  unrealisedPnl,
  scoreCoin,
  type CopyFollow,
  type PaperFuturesPosition,
  type PaperState,
} from "@/lib/crypto";
import { STRATEGY_LABELS, buildSignal, evaluateStatus, loadSignalWatchlist, type Signal, type WatchlistEntry } from "@/lib/signals";
import {
  MORE_STRATEGIES,
  leaderSignalsFromScores,
  leaderStats,
  type LeaderSignal,
} from "@/lib/dashboard";

function loadPaper(): PaperState {
  try {
    const raw = localStorage.getItem(PAPER_KEY);
    if (raw) return normalizePaper(JSON.parse(raw) as unknown);
  } catch {
    // fall through
  }
  return emptyPaper();
}

function loadFollows(): CopyFollow[] {
  try {
    return JSON.parse(localStorage.getItem(COPY_KEY) ?? "[]") as CopyFollow[];
  } catch {
    return [];
  }
}

function priceDigits(p: number) {
  return p < 10 ? 4 : 2;
}
function fmtP(p: number) {
  return p > 0 ? fmtUsd(p, priceDigits(p)) : "—";
}
function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
function timeLabel(t: number) {
  return new Date(t).toLocaleString();
}

function signalPill(signal: string) {
  if (signal === "LONG") return "bg-emerald-500 text-zinc-950";
  if (signal === "RANGE") return "bg-amber-400 text-zinc-950";
  return "bg-zinc-700 text-zinc-200";
}

function DashboardInner() {
  const [state, setState] = useState<PaperState>(emptyPaper);
  const [follows, setFollows] = useState<CopyFollow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [msg, setMsg] = useState("");
  const [signals, setSignals] = useState<Record<string, LeaderSignal>>({});
  const [signalAt, setSignalAt] = useState<Date | null>(null);
  const [tickers, setTickers] = useState<Record<string, { change24hPct: number; volume24h: number }>>({});
  const [suggestions, setSuggestions] = useState<Signal[]>([]);
  // Watchlist — the SAME shared list as /paper (one key, one helper in
  // lib/signals.ts), so adding on Paper Trading shows up here too.
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>([]);
  const [sugLoading, setSugLoading] = useState(true);
  const router = useRouter();

  // Live prices: Binance WebSocket stream, REST polling fallback.
  const { ticks, status: liveStatus } = useLiveTickers();
  const prices: Record<string, number> = {};
  for (const [sym, t] of Object.entries(ticks)) prices[sym] = t.price;
  const pricesRef = useRef(prices);
  const stateRef = useRef(state);
  useEffect(() => {
    pricesRef.current = prices;
    stateRef.current = state;
  });

  useEffect(() => {
    setState(loadPaper());
    setFollows(loadFollows());
    setWatchlist(loadSignalWatchlist());
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(PAPER_KEY, JSON.stringify(state));
  }, [state, loaded]);

  function refreshLocal() {
    setState(loadPaper());
    setFollows(loadFollows());
    setWatchlist(loadSignalWatchlist());
    setMsg("Dashboard refreshed from this browser's saved paper data.");
  }

  // --- Leader signals: same rules as /copy, re-evaluated every 30s ---
  const evalSignals = useCallback(async () => {
    try {
      const [btcT, btcK, ethT, ethK] = await Promise.all([
        fetchTicker("BTCUSDT"),
        fetchKlines("BTCUSDT", "4h", 200),
        fetchTicker("ETHUSDT"),
        fetchKlines("ETHUSDT", "4h", 200),
      ]);
      const btc = scoreCoin(btcK.klines, btcT.ticker);
      const eth = scoreCoin(ethK.klines, ethT.ticker);
      const btcLast = btcK.klines[btcK.klines.length - 1];
      const swept = btcLast.low < btc.swingLow * 1.001 && btcLast.close > btc.swingLow;
      setSignals(leaderSignalsFromScores(btc.breakdown.total, eth.breakdown.total, swept));
      setSignalAt(new Date());
    } catch {
      // signals stay as they were; the badge shows the live status
    }
  }, []);

  useEffect(() => {
    evalSignals();
    const id = setInterval(evalSignals, 30_000);
    return () => clearInterval(id);
  }, [evalSignals]);

  // --- Market: 24h change for all 10 coins + top suggestion ---
  const loadMarket = useCallback(async () => {
    try {
      const rows = await Promise.all(COINS.map((c) => fetchTicker(c.symbol)));
      const next: Record<string, { change24hPct: number; volume24h: number }> = {};
      rows.forEach((r, i) => {
        next[COINS[i].symbol] = { change24hPct: r.ticker.change24hPct, volume24h: r.ticker.quoteVolume24h };
      });
      setTickers(next);
    } catch {
      // keep previous values
    }
    try {
      const built = await Promise.all(
        COINS.map(async (coin) => {
          const [t, k, f] = await Promise.all([
            fetchTicker(coin.symbol),
            fetchKlines(coin.symbol, "4h", 200),
            fetchFunding(coin.symbol),
          ]);
          const source = t.source === "live-binance" && k.source === "live-binance" ? "live-binance" : "live-coingecko";
          return buildSignal(coin, t.ticker, k.klines, "4h", {
            fundingRate: f.source === "live-futures" ? f.fundingRate : null,
            fundingLive: f.source === "live-futures",
            source,
          });
        }),
      );
      setSuggestions(built.filter((s): s is Signal => s !== null));
    } catch {
      // suggestions stay empty; the section says so
    } finally {
      setSugLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMarket();
    const id = setInterval(loadMarket, 60_000);
    return () => clearInterval(id);
  }, [loadMarket]);

  // --- Derived values (all live) ---
  const value = portfolioValue(state, prices);
  const pnl = value - STARTING_CASH;
  const pnlPct = (pnl / STARTING_CASH) * 100;
  const unreal = unrealisedPnl(state, prices);
  const spotValue = Object.entries(state.holdings).reduce((a, [sym, h]) => a + h.qty * (prices[sym] ?? 0), 0);
  const marginUsed = futuresMarginUsed(state);
  const invested = spotValue + marginUsed;
  const openPositions = Object.keys(state.holdings).length + state.futures.length;

  // Today's P&L: value now vs the last equity point before today.
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const beforeToday = state.equityHistory.filter((h) => h.t < startOfToday.getTime());
  const todayBase = beforeToday.length > 0 ? beforeToday[beforeToday.length - 1].value : STARTING_CASH;
  const todayPnl = value - todayBase;

  // Live score per coin, for the watchlist rows (score now vs at publish).
  const scoreBySymbol: Record<string, number> = {};
  for (const s of suggestions) scoreBySymbol[s.symbol] = s.score;

  // Tracking window: since the first paper trade (or account start).
  const firstTradeAt = state.trades.length > 0 ? state.trades[state.trades.length - 1].time : state.equityHistory[0]?.t ?? Date.now();
  const windowLabel = `since ${new Date(firstTradeAt).toLocaleDateString()}`;

  // --- Close a position (same paper rules as /paper) ---
  function recordEquity(next: PaperState) {
    const v = portfolioValue(next, pricesRef.current);
    next.equityHistory = [...next.equityHistory.slice(-200), { t: Date.now(), value: v }];
  }
  function closeSpot(symbol: string) {
    const h = state.holdings[symbol];
    const price = prices[symbol];
    if (!h || !price) return;
    const next: PaperState = JSON.parse(JSON.stringify(state)) as PaperState;
    const notional = h.qty * price;
    const fee = notional * PAPER_FEE_PCT;
    const realised = h.qty * (price - h.avgCost);
    next.realisedPnl += realised;
    delete next.holdings[symbol];
    next.cash += notional - fee;
    next.trades.unshift({ id: uid(), time: Date.now(), symbol, side: "SELL", qty: h.qty, price, fee, total: notional, source: "manual", kind: "spot" });
    recordEquity(next);
    setState(next);
    setMsg(`Sold ${h.qty.toFixed(6)} ${symbol.replace("USDT", "")} at ${fmtP(price)} — realised P&L ${fmtUsd(realised)} (fee ${fmtUsd(fee)}). Paper only.`);
  }
  function closeFutures(id: string) {
    const pos = state.futures.find((p) => p.id === id);
    const price = pos ? prices[pos.symbol] : 0;
    if (!pos || !price) return;
    const next: PaperState = JSON.parse(JSON.stringify(state)) as PaperState;
    const pnlF = futuresPnl(pos, price);
    const closeNotional = pos.qty * price;
    const closeFee = closeNotional * PAPER_FEE_PCT;
    next.cash += pos.margin + pnlF - closeFee;
    next.realisedPnl += pnlF;
    next.futures = next.futures.filter((p) => p.id !== pos.id);
    next.trades.unshift({
      id: uid(), time: Date.now(), symbol: pos.symbol,
      side: pos.side === "LONG" ? "CLOSE LONG" : "CLOSE SHORT",
      qty: pos.qty, price, fee: closeFee, total: closeNotional, source: "manual", kind: "futures", leverage: pos.leverage,
    });
    recordEquity(next);
    setState(next);
    setMsg(`Closed ${pos.side} ${pos.qty.toFixed(6)} ${pos.symbol.replace("USDT", "")} (${pos.leverage}x) at ${fmtP(price)} — P&L ${fmtUsd(pnlF)} (fee ${fmtUsd(closeFee)}). Paper only.`);
  }

  // --- Leader tracking (from copied paper trades) ---
  const leaderRows = LEADERS.map((l) => {
    const follow = follows.find((f) => f.leaderId === l.id);
    const sig = signals[l.id];
    const stats = leaderStats(l.id, state.trades, prices);
    return { leader: l, follow, sig, stats };
  });

  // --- Strategies compared: all 12, one table, same columns ---
  type CompareRow = {
    id: string;
    name: string;
    group: string;
    live: string;
    score: number | null;
    trades: number;
    inUsd: number | null;
    currentValue: number | null;
    realised: number | null;
    unrealised: number | null;
    wins: number | null;
    losses: number | null;
    best: number | null;
    worst: number | null;
    actionLabel: string;
    actionHref: string;
  };
  const compareRows: CompareRow[] = [
    ...leaderRows.map(({ leader, sig, stats }) => ({
      id: leader.id,
      name: leader.name,
      group: "Top 3",
      live: sig ? `${sig.signal} — ${sig.reason}` : "Loading live signal…",
      score: sig ? sig.score : null,
      trades: stats.trades,
      inUsd: stats.inUsd,
      currentValue: stats.currentValue,
      realised: stats.realised,
      unrealised: stats.unrealised,
      wins: stats.wins,
      losses: stats.losses,
      best: stats.best,
      worst: stats.worst,
      actionLabel: stats.trades === 0 ? "Copy a signal →" : "Open Copy Trading →",
      actionHref: "/copy",
    })),
    ...MORE_STRATEGIES.map((m) => ({
      id: m.id,
      name: m.name,
      group: "More strategies",
      live: "Not tracked live yet — no live rule wired up for this strategy",
      score: null,
      trades: 0,
      inUsd: null,
      currentValue: null,
      realised: null,
      unrealised: null,
      wins: null,
      losses: null,
      best: null,
      worst: null,
      actionLabel: "Start paper-trading it →",
      actionHref: "/paper",
    })),
  ];
  const ranked = leaderRows
    .filter((r) => r.stats.trades > 0)
    .map((r) => ({ name: r.leader.name, total: r.stats.realised + r.stats.unrealised, trades: r.stats.trades }))
    .sort((a, b) => b.total - a.total);
  const bestStrategy = ranked[0] ?? null;
  const worstStrategy = ranked.length > 1 ? ranked[ranked.length - 1] : null;

  // --- Market section ---
  const marketRows = COINS.map((c) => {
    const t = tickers[c.symbol];
    const livePrice = prices[c.symbol] ?? 0;
    const sig = suggestions.find((s) => s.symbol === c.symbol);
    return { coin: c, change24hPct: t?.change24hPct ?? 0, volume24h: t?.volume24h ?? 0, livePrice, score: sig?.score ?? null };
  }).sort((a, b) => b.change24hPct - a.change24hPct);
  const winner = marketRows[0];
  const loser = marketRows[marketRows.length - 1];
  const topScores = [...marketRows].filter((r) => r.score !== null).sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 3);
  const topSuggestion = suggestions
    .filter((s) => s.direction !== "Watch")
    .sort((a, b) => b.score - a.score)[0];

  // --- Equity chart (area) ---
  const hist = state.equityHistory;
  const maxV = Math.max(...hist.map((h) => h.value), STARTING_CASH);
  const minV = Math.min(...hist.map((h) => h.value), STARTING_CASH);
  const span = maxV - minV || 1;
  const xy = hist.map((h, i) => ({
    x: (i / Math.max(1, hist.length - 1)) * 100,
    y: 100 - ((h.value - minV) / span) * 90 - 5,
  }));
  const linePoints = xy.map((p) => `${p.x},${p.y}`).join(" ");
  const areaPoints = `0,100 ${linePoints} 100,100`;

  // --- Allocation ---
  const alloc: { label: string; value: number; color: string }[] = [{ label: "Cash (free to trade)", value: state.cash, color: "bg-zinc-500" }];
  const allocColors = ["bg-emerald-500", "bg-teal-400", "bg-lime-400", "bg-cyan-400", "bg-green-400", "bg-emerald-300", "bg-amber-400", "bg-orange-400", "bg-sky-400", "bg-violet-400"];
  let ci = 0;
  for (const [sym, h] of Object.entries(state.holdings)) {
    alloc.push({ label: `${sym.replace("USDT", "")} — you own`, value: h.qty * (prices[sym] ?? 0), color: allocColors[ci++ % allocColors.length] });
  }
  for (const p of state.futures) {
    alloc.push({ label: `${p.symbol.replace("USDT", "")} ${p.side} ${p.leverage}x (margin + P&L)`, value: Math.max(0, p.margin + futuresPnl(p, prices[p.symbol] ?? p.entryPrice)), color: "bg-red-400" });
  }
  const allocTotal = alloc.reduce((a, x) => a + x.value, 0);

  // --- Top picks to try: ranked by analyser score + signal quality, NEVER
  // by 24h change (24h change is shown as context only). A pick only
  // exists at score 60+; below that, waiting is the right trade. ---
  const tradeable = suggestions.filter((s) => s.direction !== "Watch").sort((a, b) => b.score - a.score);
  const topPicks = tradeable.filter((s) => s.score >= 60).slice(0, 3);
  const bestScore = suggestions.length > 0 ? Math.max(...suggestions.map((s) => s.score)) : null;

  function paperTradePick(s: Signal) {
    const prefill = {
      symbol: s.symbol,
      direction: s.direction,
      amountUsd: Math.round(s.positionSizeUsd),
      stop: s.stop,
      target: s.target1,
    };
    try {
      localStorage.setItem(PAPER_PREFILL_KEY, JSON.stringify(prefill));
    } catch {
      // fall through — /paper still opens, just unfilled
    }
    router.push("/paper");
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-black text-white">Dashboard</h1>
          <p className="mt-1 text-zinc-400">
            We lead, you follow — our top coins, top strategies and top picks, tracked live. This is home once
            you&apos;re signed in.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={refreshLocal}
            className="rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-sm font-bold text-zinc-200 hover:bg-zinc-800"
          >
            Refresh data
          </button>
          <Link href="/paper" className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-bold text-zinc-950 shadow-md shadow-emerald-500/25 hover:bg-emerald-400">
            Paper Trading →
          </Link>
          <Link href="/copy" className="rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-sm font-bold text-zinc-200 hover:bg-zinc-800">
            Copy Trading →
          </Link>
        </div>
      </div>

      {/* Honesty banner */}
      <div className="mt-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm leading-relaxed text-amber-200 shadow-md shadow-black/30">
        <p className="font-bold">PAPER / EDUCATIONAL ONLY — NOT financial advice. No real money, no API keys, no backend.</p>
        <p className="mt-1">
          Everything on this page is simulated and saved in this browser only. All signals are <b>UNTESTED</b> —
          never a guarantee. Leader results come from <b>your own copied paper trades</b>, not from a real
          trader&apos;s history.
        </p>
      </div>

      <p className="mt-3 text-xs">
        <span className={`rounded-full px-2.5 py-1 font-bold ${liveStatus === "LIVE" ? "bg-emerald-500/15 text-emerald-300" : liveStatus === "RECONNECTING" ? "bg-amber-500/15 text-amber-300" : "bg-red-500/15 text-red-300"}`}>
          {liveStatus === "LIVE" ? "● LIVE — prices streaming, everything below re-values live" : liveStatus === "RECONNECTING" ? "◐ RECONNECTING — polling every 8s" : "○ OFFLINE"}
        </span>
        {signalAt && <span className="ml-2 text-zinc-500">Leader signals re-evaluated {signalAt.toLocaleTimeString()} · every 30s</span>}
      </p>

      {msg && <p className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200">{msg}</p>}

      {/* Top strip */}
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-3">
        {[
          { label: "Portfolio value (live)", value: fmtUsd(value), sub: "Cash + what you own + futures margin & P&L", tone: "text-white" },
          { label: "Cash — free to trade", value: fmtUsd(state.cash), sub: "Margin for futures is already set aside", tone: "text-white" },
          { label: "Invested", value: fmtUsd(invested), sub: `Spot ${fmtUsd(spotValue)} · Futures margin ${fmtUsd(marginUsed)}`, tone: "text-white" },
          { label: "Total P&L", value: `${pnl >= 0 ? "+" : ""}${fmtUsd(pnl)} (${fmtPct(pnlPct)})`, sub: `Realised ${fmtUsd(state.realisedPnl)} · started at ${fmtUsd(STARTING_CASH)}`, tone: pnl >= 0 ? "text-emerald-400" : "text-red-400" },
          { label: "Today's P&L", value: `${todayPnl >= 0 ? "+" : ""}${fmtUsd(todayPnl)}`, sub: "Since midnight, live — resets daily", tone: todayPnl >= 0 ? "text-emerald-400" : "text-red-400" },
          { label: "Open positions", value: String(openPositions), sub: `${Object.keys(state.holdings).length} spot · ${state.futures.length} futures`, tone: "text-white" },
        ].map((s) => (
          <div key={s.label} className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 shadow-md shadow-black/30">
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{s.label}</p>
            <p className={`mt-1 text-xl font-black ${s.tone}`}>{s.value}</p>
            <p className="mt-0.5 text-xs text-zinc-500">{s.sub}</p>
          </div>
        ))}
      </div>

      {/* Top picks to try */}
      <div className="mt-6 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-5 shadow-md shadow-black/30">
        <h2 className="font-bold text-white">Where we&apos;re leading — follow this</h2>
        <p className="mt-1 text-sm font-bold text-amber-300">
          Paper only, untested, not financial advice. A top pick is the strongest signal right now, not a guarantee.
        </p>
        <p className="mt-1 text-xs text-zinc-500">
          This is our lead: what we&apos;re doing, where we&apos;re putting paper money — and you follow by copying it
          into paper. Ranked by analyser score + signal quality (4H, all 10 coins) — never by 24h change. The 24h
          change is shown as context only; a coin up the most today is not automatically a pick.
        </p>
        {sugLoading && <p className="mt-4 text-sm text-zinc-400">Scanning all 10 coins for setups…</p>}
        {!sugLoading && topPicks.length === 0 && (
          <p className="mt-4 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 text-sm text-zinc-300">
            {bestScore !== null
              ? `No strong pick right now — best score is ${bestScore}/100, below the 60 threshold. Waiting is the right trade.`
              : "No signals could be generated — live data unreachable from here. Try refreshing, or open the Signals page."}
          </p>
        )}
        {!sugLoading && topPicks.length > 0 && (
          <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {topPicks.map((s, i) => {
              const live = prices[s.symbol] ?? s.priceAtPublish;
              const change = tickers[s.symbol]?.change24hPct;
              return (
                <div key={s.id} className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 shadow-md shadow-black/30">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-white">
                      <span className="mr-2 rounded-full bg-emerald-500 px-2.5 py-1 text-xs font-black text-zinc-950">#{i + 1}</span>
                      {s.base} <span className="font-normal text-zinc-500">/ USDT · {s.timeframe}</span>
                    </p>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${s.direction === "Long" ? "bg-emerald-500 text-zinc-950" : s.direction === "Short" ? "bg-red-500 text-white" : "bg-amber-400 text-zinc-950"}`}>{s.direction}</span>
                  </div>
                  <p className="mt-1 text-sm text-zinc-400">{STRATEGY_LABELS[s.strategy]}</p>
                  <div className="mt-2 flex items-end justify-between">
                    <p className="text-2xl font-black text-emerald-300">{s.score}<span className="text-sm font-normal text-zinc-500">/100</span></p>
                    <p className="text-xs text-zinc-500">
                      Live {fmtP(live)}
                      {change !== undefined && change !== null ? ` · 24h ${fmtPct(change)} (context only)` : ""}
                    </p>
                  </div>
                  <dl className="mt-2 space-y-1 text-xs text-zinc-300">
                    <div className="flex justify-between"><dt className="text-zinc-500">Entry zone</dt><dd className="font-bold text-white">{fmtP(s.entryLow)} – {fmtP(s.entryHigh)}</dd></div>
                    <div className="flex justify-between"><dt className="text-zinc-500">Stop — if this hits, you&apos;re out</dt><dd className="font-bold text-red-300">{fmtP(s.stop)}</dd></div>
                    <div className="flex justify-between"><dt className="text-zinc-500">Target 1 / Target 2</dt><dd className="font-bold text-emerald-300">{fmtP(s.target1)} ({s.target1R}R) / {fmtP(s.target2)} ({s.target2R}R)</dd></div>
                    <div className="flex justify-between"><dt className="text-zinc-500">Suggested size (1% risk)</dt><dd className="font-bold text-white">{fmtUsd(s.positionSizeUsd)}</dd></div>
                  </dl>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-400"><b className="text-zinc-200">Why we&apos;re leading with this:</b> {s.reasoning[0]}</p>
                  <button
                    onClick={() => paperTradePick(s)}
                    className="mt-3 w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-zinc-950 shadow-md shadow-emerald-500/25 transition-all hover:bg-emerald-400 active:scale-[0.98]"
                  >
                    Paper trade this →
                  </button>
                  <p className="mt-1.5 text-center text-[11px] text-zinc-500">
                    Opens /paper pre-filled{s.direction === "Short" ? " as a 1x paper futures short" : " as a spot buy"}. You confirm it — nothing is bought automatically.
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Your watchlist — the same shared list as /paper */}
      <div className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-black text-white">Your watchlist</h2>
          <Link href="/paper" className="text-sm font-bold text-emerald-400 hover:underline">Manage it on Paper Trading →</Link>
        </div>
        <p className="mt-1 text-sm text-zinc-400">
          Short / Range / Watch ideas you saved — live price, live score and status, re-valued live. Add one from
          Paper Trading → Invest here.
        </p>
        {watchlist.length === 0 ? (
          <p className="mt-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-sm text-zinc-400">
            Nothing watched yet — tap “Add to watchlist” on an idea in Paper Trading → Invest here and it will
            appear here too.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {watchlist.map((w) => {
              const livePrice = prices[w.symbol] ?? w.priceAtPublish;
              const liveScore = scoreBySymbol[w.symbol];
              const st = evaluateStatus(
                { direction: w.direction, stop: w.stop, target1: w.target1, target2: w.target2, invalidation: w.stop },
                livePrice,
              );
              return (
                <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-sm">
                  <p className="text-zinc-200">
                    <b className="text-white">{w.base}</b> · {w.direction} · {STRATEGY_LABELS[w.strategy]} · Live {fmtP(livePrice)}
                    {liveScore !== undefined ? (
                      <> · Score now <b className="text-emerald-300">{liveScore}/100</b> <span className="text-zinc-500">(was {w.scoreAtPublish} at publish)</span></>
                    ) : (
                      <> · Score at publish {w.scoreAtPublish}/100</>
                    )}
                  </p>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${st.status === "Stopped out" ? "bg-red-500/15 text-red-300" : st.status === "Target hit" ? "bg-emerald-500/15 text-emerald-300" : st.status === "Invalidated" ? "bg-amber-500/15 text-amber-300" : "bg-zinc-500/15 text-zinc-300"}`}>{st.status}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Copy trading tracker */}
      <div className="mt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-black text-white">Follow our leaders — our strategies, tracked live</h2>
          <Link href="/copy" className="text-sm font-bold text-emerald-400 hover:underline">Open Copy Trading →</Link>
        </div>
        <p className="mt-1 text-sm text-zinc-400">
          Our 3 strategies, leading the way — live signal right now, what you&apos;re following, and what your copied
          trades are actually worth, re-valued live. These leaders are simulated paper strategies, not real people.
        </p>
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          {leaderRows.map(({ leader, follow, sig, stats }) => (
            <div key={leader.id} className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-lg font-bold text-white">{leader.name}</h3>
                  <p className="text-sm text-emerald-300">{leader.strategy}</p>
                </div>
                <span className="rounded-full bg-zinc-800 px-2 py-1 text-[11px] font-bold text-zinc-300">SIMULATED · PAPER</span>
              </div>
              {sig ? (
                <p className="mt-3 rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-sm">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${signalPill(sig.signal)}`}>Live signal: {sig.signal}</span>
                  <span className="ml-2 text-zinc-400">{sig.reason}</span>
                </p>
              ) : (
                <p className="mt-3 text-sm text-zinc-500">Loading live signal…</p>
              )}
              <p className="mt-3 text-sm text-zinc-300">
                {follow ? (
                  <>You&apos;re following — <b className="text-emerald-300">{fmtUsd(follow.allocation)} virtual allocated</b> since {new Date(follow.followedAt).toLocaleDateString()}</>
                ) : (
                  <>You&apos;re not following this one yet — <Link href="/copy" className="font-bold text-emerald-400 hover:underline">follow it on Copy Trading →</Link></>
                )}
              </p>
              {stats.trades === 0 ? (
                <p className="mt-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-sm text-zinc-400">
                  No copies yet — follow this leader and copy a signal to start tracking it.
                </p>
              ) : (
                <dl className="mt-3 space-y-1.5 text-sm">
                  <div className="flex justify-between"><dt className="text-zinc-500">Copied trades</dt><dd className="font-bold text-white">{stats.trades}</dd></div>
                  <div className="flex justify-between"><dt className="text-zinc-500">$ copied in</dt><dd className="font-bold text-white">{fmtUsd(stats.inUsd)}</dd></div>
                  <div className="flex justify-between"><dt className="text-zinc-500">Current value (live)</dt><dd className="font-bold text-white">{fmtUsd(stats.currentValue)}</dd></div>
                  <div className="flex justify-between">
                    <dt className="text-zinc-500">You&apos;re up / down on copies</dt>
                    <dd className={`font-bold ${stats.unrealised >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {stats.unrealised >= 0 ? "+" : ""}{fmtUsd(stats.unrealised)}
                    </dd>
                  </div>
                  <div className="flex justify-between"><dt className="text-zinc-500">Realised P&L</dt><dd className="font-bold text-white">{fmtUsd(stats.realised)}*</dd></div>
                  <div className="flex justify-between"><dt className="text-zinc-500">Wins / losses (paper, unrealised)</dt><dd className="font-bold text-white">{stats.wins}W / {stats.losses}L</dd></div>
                  <div className="flex justify-between"><dt className="text-zinc-500">Best copied trade</dt><dd className={`font-bold ${stats.best !== null && stats.best >= 0 ? "text-emerald-400" : "text-red-400"}`}>{stats.best !== null ? `${stats.best >= 0 ? "+" : ""}${fmtUsd(stats.best)}` : "—"}</dd></div>
                  <div className="flex justify-between"><dt className="text-zinc-500">Worst copied trade</dt><dd className={`font-bold ${stats.worst !== null && stats.worst >= 0 ? "text-emerald-400" : "text-red-400"}`}>{stats.worst !== null ? `${stats.worst >= 0 ? "+" : ""}${fmtUsd(stats.worst)}` : "—"}</dd></div>
                </dl>
              )}
              <p className="mt-3 text-xs leading-relaxed text-zinc-500">
                <b className="text-zinc-300">Rule:</b> {leader.rule}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-zinc-500">
          * Realised P&L per leader isn&apos;t tracked yet — when a copied position is sold, the sale is recorded as
          manual / stop / target, not under the leader&apos;s name, so it can&apos;t be attributed. Unrealised P&L above
          is live and per copied trade.
        </p>
      </div>

      {/* Strategies compared — all 12 */}
      <div className="mt-8">
        <h2 className="text-xl font-black text-white">Follow a strategy</h2>
        <p className="mt-1 text-sm text-zinc-400">
          All 12 strategies, same columns, same window: <b className="text-zinc-200">{windowLabel}</b>. Each row is a
          lead to follow — the Top 3 are tracked live from your copied trades; the other 9 show honestly what is
          measurable today.
        </p>

        {ranked.length > 0 && bestStrategy && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-emerald-300">Ahead so far (paper P&L)</p>
              <p className="mt-1 text-lg font-black text-white">
                {bestStrategy.name} — {bestStrategy.total >= 0 ? "+" : ""}{fmtUsd(bestStrategy.total)} on {bestStrategy.trades} trade(s)
              </p>
            </div>
            <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-red-300">Behind so far (paper P&L)</p>
              {worstStrategy ? (
                <p className="mt-1 text-lg font-black text-white">
                  {worstStrategy.name} — {worstStrategy.total >= 0 ? "+" : ""}{fmtUsd(worstStrategy.total)} on {worstStrategy.trades} trade(s)
                </p>
              ) : (
                <p className="mt-1 text-sm text-zinc-300">Only one strategy has paper trades so far — nothing to compare against yet.</p>
              )}
            </div>
          </div>
        )}
        {ranked.length === 0 && (
          <p className="mt-4 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 text-sm text-zinc-300">
            No paper trades under any strategy yet — copy a signal or place a paper trade to start the ranking.
          </p>
        )}
        <p className="mt-3 text-xs leading-relaxed text-amber-200/90">
          ⚠️ Paper, small sample, UNTESTED — this is not a ranking to bet on. A strategy with 10 trades and one with
          0 trades cannot be compared; the table shows the sample size so you can see that.
        </p>

        <div className="mt-4 overflow-x-auto rounded-2xl border border-zinc-800 bg-zinc-900/60 shadow-md shadow-black/30">
          <table className="w-full min-w-[1180px] text-left text-sm">
            <thead>
              <tr className="border-b border-zinc-800 text-zinc-400">
                <th className="px-3 py-2">Strategy</th>
                <th className="px-3 py-2">Live signal / status</th>
                <th className="px-3 py-2">Score</th>
                <th className="px-3 py-2">Paper trades</th>
                <th className="px-3 py-2">$ in</th>
                <th className="px-3 py-2">Current value</th>
                <th className="px-3 py-2">Realised*</th>
                <th className="px-3 py-2">Unrealised</th>
                <th className="px-3 py-2">W / L</th>
                <th className="px-3 py-2">Best trade</th>
                <th className="px-3 py-2">Worst trade</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {compareRows.map((r) => (
                <tr key={r.id} className="border-b border-zinc-800/60 align-top">
                  <td className="px-3 py-2">
                    <p className="font-bold text-white">{r.name}</p>
                    <p className="text-xs text-zinc-500">{r.group}</p>
                  </td>
                  <td className="max-w-[220px] px-3 py-2 text-zinc-300">{r.live}</td>
                  <td className="px-3 py-2 font-bold text-white">{r.score !== null ? `${r.score}/100` : "—"}</td>
                  <td className="px-3 py-2 text-zinc-300">{r.trades > 0 ? r.trades : "No trades yet"}</td>
                  <td className="px-3 py-2 text-zinc-300">{r.inUsd !== null ? fmtUsd(r.inUsd) : "—"}</td>
                  <td className="px-3 py-2 text-zinc-300">{r.currentValue !== null ? fmtUsd(r.currentValue) : "—"}</td>
                  <td className="px-3 py-2 text-zinc-300">{r.realised !== null ? fmtUsd(r.realised) : "—"}</td>
                  <td className={`px-3 py-2 font-bold ${r.unrealised !== null && r.unrealised >= 0 ? "text-emerald-400" : r.unrealised !== null ? "text-red-400" : "text-zinc-300"}`}>
                    {r.unrealised !== null ? `${r.unrealised >= 0 ? "+" : ""}${fmtUsd(r.unrealised)}` : "—"}
                  </td>
                  <td className="px-3 py-2 text-zinc-300">{r.wins !== null && r.losses !== null ? `${r.wins}W / ${r.losses}L` : "—"}</td>
                  <td className={`px-3 py-2 font-bold ${r.best !== null && r.best >= 0 ? "text-emerald-400" : r.best !== null ? "text-red-400" : "text-zinc-300"}`}>
                    {r.best !== null ? `${r.best >= 0 ? "+" : ""}${fmtUsd(r.best)}` : "—"}
                  </td>
                  <td className={`px-3 py-2 font-bold ${r.worst !== null && r.worst >= 0 ? "text-emerald-400" : r.worst !== null ? "text-red-400" : "text-zinc-300"}`}>
                    {r.worst !== null ? `${r.worst >= 0 ? "+" : ""}${fmtUsd(r.worst)}` : "—"}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Link href={r.actionHref} className="whitespace-nowrap rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs font-bold text-emerald-300 hover:bg-zinc-800">
                      {r.actionLabel}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-zinc-500">
          * Realised P&L per strategy isn&apos;t tracked yet (sells aren&apos;t attributed to a strategy). The 9
          &quot;More strategies&quot; rows show &quot;Not tracked live yet&quot; because no live rule is wired up for
          them and manual paper trades can&apos;t be attributed to a strategy — start paper-trading one and its
          results will appear here once trades are tagged to it. Win rates and returns are never invented for
          strategies with no trades.
        </p>
      </div>

      {/* Portfolio */}
      <div className="mt-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-black text-white">Your portfolio — live</h2>
          <Link href="/paper" className="text-sm font-bold text-emerald-400 hover:underline">Open Paper Trading →</Link>
        </div>
        <div className="mt-4 grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30">
            <h3 className="font-bold text-white">Your money over time</h3>
            {hist.length < 2 ? (
              <p className="mt-2 text-sm text-zinc-500">No trades yet — your chart grows as you trade. Starting value $10,000.</p>
            ) : (
              <>
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="mt-3 h-36 w-full">
                  <defs>
                    <linearGradient id="dashEqFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10b981" stopOpacity="0.35" />
                      <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <polygon points={areaPoints} fill="url(#dashEqFill)" />
                  <polyline points={linePoints} fill="none" stroke="#10b981" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
                </svg>
                <p className="mt-1 flex justify-between text-xs text-zinc-500">
                  <span>Start {fmtUsd(hist[0]?.value ?? STARTING_CASH)}</span>
                  <span>Now {fmtUsd(value)}</span>
                </p>
              </>
            )}
            <p className="mt-1 text-xs text-zinc-500">
              Range {fmtUsd(minV)} – {fmtUsd(maxV)} · {hist.length} recorded point(s).
            </p>
          </div>
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30">
            <h3 className="font-bold text-white">Where your money is</h3>
            {allocTotal <= 0 ? (
              <p className="mt-2 text-sm text-zinc-500">All cash — buy something in Paper Trading to see your allocation.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {alloc.map((a) => {
                  const pct = allocTotal > 0 ? (a.value / allocTotal) * 100 : 0;
                  return (
                    <li key={a.label}>
                      <div className="flex justify-between text-sm">
                        <span className="text-zinc-300">{a.label}</span>
                        <span className="font-bold text-white">{fmtUsd(a.value)} <span className="font-normal text-zinc-500">({pct.toFixed(1)}%)</span></span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-zinc-800">
                        <div className={`h-full rounded-full ${a.color}`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-3 text-xs text-zinc-500">Bars are shares of your live portfolio value ({fmtUsd(value)}). Futures show margin + live P&L, not the full notional.</p>
          </div>
        </div>

        {/* Open positions */}
        <div className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30">
          <h3 className="font-bold text-white">Your open positions — live P&L</h3>
          {Object.keys(state.holdings).length === 0 && state.futures.length === 0 ? (
            <p className="mt-2 text-sm text-zinc-500">No open positions. Place a paper trade to start tracking one here.</p>
          ) : (
            <>
              {Object.keys(state.holdings).length > 0 && (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-zinc-800 text-zinc-400">
                        <th className="py-2">Coin</th>
                        <th className="py-2">You own</th>
                        <th className="py-2">Avg cost</th>
                        <th className="py-2">Live price</th>
                        <th className="py-2">Value</th>
                        <th className="py-2">You&apos;re up / down</th>
                        <th className="py-2">Stop / Target</th>
                        <th className="py-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(state.holdings).map(([sym, h]) => {
                        const p = prices[sym] ?? 0;
                        const pnlH = h.qty * (p - h.avgCost);
                        const pnlPctH = h.avgCost > 0 ? ((p - h.avgCost) / h.avgCost) * 100 : 0;
                        return (
                          <tr key={sym} className="border-b border-zinc-800/60">
                            <td className="py-2 font-bold text-white">{sym.replace("USDT", "")}</td>
                            <td className="py-2 text-zinc-300">{h.qty.toFixed(6)}</td>
                            <td className="py-2 text-zinc-300">{fmtUsd(h.avgCost, 2)}</td>
                            <td className="py-2 text-zinc-300">{p ? fmtP(p) : "—"}</td>
                            <td className="py-2 text-white">{fmtUsd(h.qty * p)}</td>
                            <td className={`py-2 font-bold ${pnlH >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                              {pnlH >= 0 ? "+" : ""}{fmtUsd(pnlH)} <span className="font-normal">({fmtPct(pnlPctH)})</span>
                            </td>
                            <td className="py-2 text-zinc-500 text-xs">
                              {h.stop ? `Stop ${fmtP(h.stop)} · ` : "No stop · "}{h.target ? `Target ${fmtP(h.target)}` : "No target"}
                            </td>
                            <td className="py-2 text-right">
                              <button onClick={() => closeSpot(sym)} className="rounded-lg bg-red-500/15 px-3 py-1.5 text-xs font-bold text-red-300 hover:bg-red-500/25">
                                Sell all
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {state.futures.length > 0 && (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-zinc-800 text-zinc-400">
                        <th className="py-2">Coin / Side</th>
                        <th className="py-2">Entry</th>
                        <th className="py-2">Live price</th>
                        <th className="py-2">Margin</th>
                        <th className="py-2">Liq. price*</th>
                        <th className="py-2">You&apos;re up / down</th>
                        <th className="py-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {state.futures.map((pos) => {
                        const p = prices[pos.symbol] ?? pos.entryPrice;
                        const pnlF = futuresPnl(pos, p);
                        const pnlPctF = pos.margin > 0 ? (pnlF / pos.margin) * 100 : 0;
                        return (
                          <tr key={pos.id} className="border-b border-zinc-800/60">
                            <td className="py-2 font-bold text-white">
                              {pos.symbol.replace("USDT", "")}{" "}
                              <span className={pos.side === "LONG" ? "text-emerald-400" : "text-red-400"}>{pos.side} {pos.leverage}x</span>
                            </td>
                            <td className="py-2 text-zinc-300">{fmtP(pos.entryPrice)}</td>
                            <td className="py-2 text-zinc-300">{fmtP(p)}</td>
                            <td className="py-2 text-white">{fmtUsd(pos.margin)}</td>
                            <td className="py-2 font-bold text-red-300">{fmtP(futuresLiqPrice(pos))}</td>
                            <td className={`py-2 font-bold ${pnlF >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                              {pnlF >= 0 ? "+" : ""}{fmtUsd(pnlF)} <span className="font-normal">({fmtPct(pnlPctF)} of margin)</span>
                            </td>
                            <td className="py-2 text-right">
                              <button onClick={() => closeFutures(pos.id)} className="rounded-lg bg-red-500/15 px-3 py-1.5 text-xs font-bold text-red-300 hover:bg-red-500/25">
                                Close
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <p className="mt-2 text-xs text-zinc-500">
                    * Liquidation price is a rough estimate (isolated margin, maintenance margin ignored). Paper
                    futures never actually liquidate here.
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Market */}
      <div className="mt-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-black text-white">Market right now</h2>
          <Link href="/winners" className="text-sm font-bold text-emerald-400 hover:underline">Full Winners board →</Link>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30">
            <p className="text-xs font-bold uppercase tracking-wide text-zinc-500">Winning today</p>
            {winner ? (
              <>
                <p className="mt-1 text-2xl font-black text-emerald-300">{winner.coin.base}</p>
                <p className="text-sm text-zinc-300">{fmtPct(winner.change24hPct)} in 24h · live {winner.livePrice ? fmtP(winner.livePrice) : "…"}</p>
                <p className="mt-1 text-xs text-zinc-500">Highest 24h change of the 10 coins — not a buy signal on its own.</p>
              </>
            ) : (
              <p className="mt-1 text-sm text-zinc-500">Loading…</p>
            )}
          </div>
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30">
            <p className="text-xs font-bold uppercase tracking-wide text-zinc-500">Losing today</p>
            {loser ? (
              <>
                <p className="mt-1 text-2xl font-black text-red-300">{loser.coin.base}</p>
                <p className="text-sm text-zinc-300">{fmtPct(loser.change24hPct)} in 24h · live {loser.livePrice ? fmtP(loser.livePrice) : "…"}</p>
                <p className="mt-1 text-xs text-zinc-500">Lowest 24h change of the 10 coins — a fall is not automatically a buy either.</p>
              </>
            ) : (
              <p className="mt-1 text-sm text-zinc-500">Loading…</p>
            )}
          </div>
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30">
            <p className="text-xs font-bold uppercase tracking-wide text-zinc-500">Top analyser scores right now</p>
            {topScores.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-500">Scores still loading…</p>
            ) : (
              <ul className="mt-2 space-y-1.5 text-sm">
                {topScores.map((r, i) => (
                  <li key={r.coin.symbol} className="flex justify-between">
                    <span className="text-zinc-300">#{i + 1} {r.coin.base}</span>
                    <span className="font-bold text-white">{r.score}/100 <span className="font-normal text-zinc-500">· 24h {fmtPct(r.change24hPct)}</span></span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        {topSuggestion && (
          <div className="mt-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-emerald-300">Top &quot;Invest here&quot; idea right now</p>
            <p className="mt-1 font-bold text-white">
              {topSuggestion.base} · {topSuggestion.direction} · {STRATEGY_LABELS[topSuggestion.strategy]} · score {topSuggestion.score}/100
            </p>
            <p className="mt-1 text-sm text-zinc-400">
              Entry {fmtP(topSuggestion.entryLow)} – {fmtP(topSuggestion.entryHigh)} · Stop {fmtP(topSuggestion.stop)} ·
              Target 1 {fmtP(topSuggestion.target1)} ({topSuggestion.target1R}R) · {topSuggestion.reasoning[0]}
            </p>
            <Link href="/paper" className="mt-3 inline-block rounded-xl bg-emerald-500 px-4 py-2 text-sm font-bold text-zinc-950 hover:bg-emerald-400">
              Trade it in Paper Trading →
            </Link>
            <p className="mt-2 text-xs text-amber-300">PAPER ONLY · UNTESTED · Not financial advice — never a guarantee.</p>
          </div>
        )}
      </div>

      {/* Activity feed */}
      <div className="mt-8 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-bold text-white">Activity — your latest trades</h2>
          <Link href="/paper" className="text-sm font-bold text-emerald-400 hover:underline">Full history in Paper Trading →</Link>
        </div>
        {state.trades.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">No trades yet. Copy a leader signal or place a paper trade and it shows up here instantly.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {state.trades.slice(0, 15).map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-zinc-950 p-3 text-sm">
                <p className="text-zinc-200">
                  <b className={t.side === "BUY" || t.side === "LONG" ? "text-emerald-400" : "text-red-400"}>{t.side}</b>{" "}
                  {t.qty.toFixed(6)} {t.symbol.replace("USDT", "")} at {fmtUsd(t.price, 2)} · {fmtUsd(t.total)} · fee {fmtUsd(t.fee)}
                  {t.kind === "futures" ? ` · Futures${t.leverage ? ` ${t.leverage}x` : ""}` : " · Spot"}
                </p>
                <p className="text-xs text-zinc-500">
                  {t.source === "manual" ? "Manual" : t.source === "stop" ? "Stop hit" : t.source === "target" ? "Target hit" : `Copied from ${t.source}`} · {timeLabel(t.time)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* How tracking works */}
      <div className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30">
        <h2 className="font-bold text-white">How tracking works</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-zinc-400">
          <li>Everything here is <b className="text-zinc-200">paper</b>: virtual $10,000, real live prices, no real money.</li>
          <li>All of it is saved in <b className="text-zinc-200">this browser only</b> (localStorage) — a different browser or device starts from $10,000 again.</li>
          <li>Leader results come from <b className="text-zinc-200">your copied trades</b> — trades you booked by pressing &quot;Copy latest signal&quot;. They are not a real trader&apos;s history, and a win here is paper / unrealised until you sell.</li>
          <li>Strategies with no trades show &quot;No trades yet&quot; honestly. No win rate or return is ever invented for them.</li>
          <li>Signals re-evaluate every 30 seconds; prices stream live. If the badge says RECONNECTING or OFFLINE, the numbers below it are the last known values, not live ones.</li>
        </ol>
      </div>
      <div className="h-8" />
    </div>
  );
}

export default function DashboardPage() {
  return (
    <RequireAuth>
      <DashboardInner />
    </RequireAuth>
  );
}
