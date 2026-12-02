"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import RequireAuth from "@/components/RequireAuth";
import Link from "next/link";
import { IconAlert, IconRefresh } from "@/components/icons";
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
  if (signal === "LONG") return "text-up";
  if (signal === "RANGE") return "text-warn";
  return "text-ink2";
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
  const alloc: { label: string; value: number; color: string }[] = [{ label: "Cash (free to trade)", value: state.cash, color: "bg-ink/20" }];
  for (const [sym, h] of Object.entries(state.holdings)) {
    alloc.push({ label: `${sym.replace("USDT", "")} — you own`, value: h.qty * (prices[sym] ?? 0), color: "bg-ink/20" });
  }
  for (const p of state.futures) {
    alloc.push({ label: `${p.symbol.replace("USDT", "")} ${p.side} ${p.leverage}x (margin + P&L, at-risk)`, value: Math.max(0, p.margin + futuresPnl(p, prices[p.symbol] ?? p.entryPrice)), color: "bg-ink/20" });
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
    <div className="container-app py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="mt-1 text-sm text-ink2">
            We lead, you follow — our top coins, top strategies and top picks, tracked live. This is home once
            you&apos;re signed in.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={refreshLocal} className="btn-secondary">
            <IconRefresh className="h-4 w-4 text-ink2" />
            Refresh data
          </button>
          <Link href="/paper" className="btn-primary">
            Paper Trading →
          </Link>
          <Link href="/copy" className="btn-secondary">
            Copy Trading →
          </Link>
        </div>
      </div>

      {/* Honesty banner */}
      <div className="honesty mt-6">
        <p><strong>Paper / educational only — not financial advice. No real money, no API keys, no backend.</strong></p>
        <p className="mt-1">
          Everything on this page is simulated and saved in this browser only. All signals are <strong>untested</strong> —
          never a guarantee. Leader results come from <strong>your own copied paper trades</strong>, not from a real
          trader&apos;s history.
        </p>
      </div>

      <p className="live-line mt-3">
        <span className={liveStatus === "LIVE" ? "live-dot" : liveStatus === "RECONNECTING" ? "live-dot-warn" : "live-dot-down"} />
        <span className={liveStatus === "LIVE" ? "text-ink2" : liveStatus === "RECONNECTING" ? "text-warn" : "text-down"}>
          {liveStatus === "LIVE" ? "Live — prices streaming, everything below re-values live" : liveStatus === "RECONNECTING" ? "Reconnecting — polling every 8s" : "Offline"}
        </span>
        {signalAt && <span className="meta">Leader signals re-evaluated {signalAt.toLocaleTimeString()} · every 30s</span>}
      </p>

      {msg && <p className="mt-4 rounded-xl border border-line bg-card p-3 text-sm text-ink2">{msg}</p>}

      {/* Top strip */}
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-3">
        {[
          { label: "Portfolio value (live)", value: fmtUsd(value), sub: "Cash + what you own + futures margin & P&L", tone: "text-ink" },
          { label: "Cash — free to trade", value: fmtUsd(state.cash), sub: "Margin for futures is already set aside", tone: "text-ink" },
          { label: "Invested", value: fmtUsd(invested), sub: `Spot ${fmtUsd(spotValue)} · Futures margin ${fmtUsd(marginUsed)}`, tone: "text-ink" },
          { label: "Total P&L", value: `${pnl >= 0 ? "+" : ""}${fmtUsd(pnl)} (${fmtPct(pnlPct)})`, sub: `Realised ${fmtUsd(state.realisedPnl)} · started at ${fmtUsd(STARTING_CASH)}`, tone: pnl >= 0 ? "text-up" : "text-down" },
          { label: "Today's P&L", value: `${todayPnl >= 0 ? "+" : ""}${fmtUsd(todayPnl)}`, sub: "Since midnight, live — resets daily", tone: todayPnl >= 0 ? "text-up" : "text-down" },
          { label: "Open positions", value: String(openPositions), sub: `${Object.keys(state.holdings).length} spot · ${state.futures.length} futures`, tone: "text-ink" },
        ].map((s) => (
          <div key={s.label} className="card">
            <p className="stat-label">{s.label}</p>
            <p className={`stat-value ${s.tone}`}>{s.value}</p>
            <p className="stat-sub">{s.sub}</p>
          </div>
        ))}
      </div>

      {/* Top picks to try */}
      <div className="card mt-6">
        <h2 className="section-title">Where we&apos;re leading — follow this</h2>
        <p className="mt-1 text-sm font-medium text-warn">
          Paper only, untested, not financial advice. A top pick is the strongest signal right now, not a guarantee.
        </p>
        <p className="mt-1 text-xs text-ink3">
          This is our lead: what we&apos;re doing, where we&apos;re putting paper money — and you follow by copying it
          into paper. Ranked by analyser score + signal quality (4H, all 10 coins) — never by 24h change. The 24h
          change is shown as context only; a coin up the most today is not automatically a pick.
        </p>
        {sugLoading && <p className="mt-4 text-sm text-ink2">Scanning all 10 coins for setups…</p>}
        {!sugLoading && topPicks.length === 0 && (
          <p className="mt-4 rounded-xl border border-line bg-deep p-4 text-sm text-ink2">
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
                <div key={s.id} className="rounded-xl border border-line bg-raised p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium text-ink">
                      <span className="meta mr-2">0{i + 1}</span>
                      {s.base} <span className="text-ink3">/ USDT · {s.timeframe}</span>
                    </p>
                    <span className={`font-mono text-xs tabular-nums ${s.direction === "Long" ? "text-up" : s.direction === "Short" ? "text-down" : "text-warn"}`}>{s.direction}</span>
                  </div>
                  <p className="mt-1 text-sm text-ink2">{STRATEGY_LABELS[s.strategy]}</p>
                  <div className="mt-2 flex items-end justify-between">
                    <p className="font-mono text-3xl font-medium tabular-nums text-accent-ink">{s.score}<span className="text-sm font-normal text-ink3">/100</span></p>
                    <p className="font-mono text-xs tabular-nums text-ink3">
                      Live {fmtP(live)}
                      {change !== undefined && change !== null ? ` · 24h ${fmtPct(change)} (context only)` : ""}
                    </p>
                  </div>
                  <dl className="mt-2 space-y-1 text-xs text-ink2">
                    <div className="flex justify-between"><dt className="text-ink3">Entry zone</dt><dd className="font-mono font-medium tabular-nums text-ink">{fmtP(s.entryLow)} – {fmtP(s.entryHigh)}</dd></div>
                    <div className="flex justify-between"><dt className="text-ink3">Stop — if this hits, you&apos;re out</dt><dd className="font-mono font-medium tabular-nums text-down">{fmtP(s.stop)}</dd></div>
                    <div className="flex justify-between"><dt className="text-ink3">Target 1 / Target 2</dt><dd className="font-mono font-medium tabular-nums text-up">{fmtP(s.target1)} ({s.target1R}R) / {fmtP(s.target2)} ({s.target2R}R)</dd></div>
                    <div className="flex justify-between"><dt className="text-ink3">Suggested size (1% risk)</dt><dd className="font-mono font-medium tabular-nums text-ink">{fmtUsd(s.positionSizeUsd)}</dd></div>
                  </dl>
                  <p className="mt-2 text-xs leading-relaxed text-ink2"><span className="font-medium text-ink">Why we&apos;re leading with this:</span> {s.reasoning[0]}</p>
                  <button
                    onClick={() => paperTradePick(s)}
                    className="btn-primary mt-3 w-full"
                  >
                    Paper trade this →
                  </button>
                  <p className="meta mt-2 text-center">
                    Opens /paper pre-filled{s.direction === "Short" ? " as a 1x paper futures short" : " as a spot buy"}. You confirm it — nothing is bought automatically.
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Your watchlist — the same shared list as /paper */}
      <div className="card mt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="section-title">Your watchlist</h2>
          <Link href="/paper" className="text-sm font-medium text-accent-ink hover:underline">Manage it on Paper Trading →</Link>
        </div>
        <p className="mt-1 text-sm text-ink2">
          Short / Range / Watch ideas you saved — live price, live score and status, re-valued live. Add one from
          Paper Trading → Invest here.
        </p>
        {watchlist.length === 0 ? (
          <p className="mt-3 rounded-xl border border-line bg-deep p-3 text-sm text-ink2">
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
                <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-deep p-3 text-sm">
                  <p className="text-ink2">
                    <span className="font-medium text-ink">{w.base}</span> · {w.direction} · {STRATEGY_LABELS[w.strategy]} · Live <span className="font-mono tabular-nums">{fmtP(livePrice)}</span>
                    {liveScore !== undefined ? (
                      <> · Score now <span className="font-mono font-medium tabular-nums text-accent-ink">{liveScore}/100</span> <span className="text-ink3">(was {w.scoreAtPublish} at publish)</span></>
                    ) : (
                      <> · Score at publish <span className="font-mono tabular-nums">{w.scoreAtPublish}/100</span></>
                    )}
                  </p>
                  <span className={`font-mono text-xs tabular-nums ${st.status === "Stopped out" ? "text-down" : st.status === "Target hit" ? "text-up" : st.status === "Invalidated" ? "text-warn" : "text-ink3"}`}>{st.status}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Copy trading tracker */}
      <div className="mt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="section-title">Follow our leaders — our strategies, tracked live</h2>
          <Link href="/copy" className="text-sm font-medium text-accent-ink hover:underline">Open Copy Trading →</Link>
        </div>
        <p className="mt-1 text-sm text-ink2">
          Our 3 strategies, leading the way — live signal right now, what you&apos;re following, and what your copied
          trades are actually worth, re-valued live. These leaders are simulated paper strategies, not real people.
        </p>
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          {leaderRows.map(({ leader, follow, sig, stats }) => (
            <div key={leader.id} className="card">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-lg font-medium text-ink">{leader.name}</h3>
                  <p className="text-sm text-accent-ink">{leader.strategy}</p>
                </div>
                <span className="meta">Simulated · paper</span>
              </div>
              {sig ? (
                <p className="mt-3 rounded-xl border border-line bg-deep p-3 text-sm">
                  <span className={`font-mono text-xs font-medium tabular-nums ${signalPill(sig.signal)}`}>Live signal: {sig.signal === "LONG" ? "Long" : sig.signal === "RANGE" ? "Range" : sig.signal}</span>
                  <span className="ml-2 text-ink2">{sig.reason}</span>
                </p>
              ) : (
                <p className="mt-3 text-sm text-ink3">Loading live signal…</p>
              )}
              <p className="mt-3 text-sm text-ink2">
                {follow ? (
                  <>You&apos;re following — <span className="font-mono font-medium tabular-nums text-accent-ink">{fmtUsd(follow.allocation)} virtual allocated</span> since {new Date(follow.followedAt).toLocaleDateString()}</>
                ) : (
                  <>You&apos;re not following this one yet — <Link href="/copy" className="font-medium text-accent-ink hover:underline">follow it on Copy Trading →</Link></>
                )}
              </p>
              {stats.trades === 0 ? (
                <p className="mt-3 rounded-xl border border-line bg-deep p-3 text-sm text-ink2">
                  No copies yet — follow this leader and copy a signal to start tracking it.
                </p>
              ) : (
                <dl className="mt-3 space-y-1.5 text-sm">
                  <div className="flex justify-between"><dt className="text-ink3">Copied trades</dt><dd className="font-mono font-medium tabular-nums text-ink">{stats.trades}</dd></div>
                  <div className="flex justify-between"><dt className="text-ink3">$ copied in</dt><dd className="font-mono font-medium tabular-nums text-ink">{fmtUsd(stats.inUsd)}</dd></div>
                  <div className="flex justify-between"><dt className="text-ink3">Current value (live)</dt><dd className="font-mono font-medium tabular-nums text-ink">{fmtUsd(stats.currentValue)}</dd></div>
                  <div className="flex justify-between">
                    <dt className="text-ink3">You&apos;re up / down on copies</dt>
                    <dd className={`font-mono font-medium tabular-nums ${stats.unrealised >= 0 ? "text-up" : "text-down"}`}>
                      {stats.unrealised >= 0 ? "+" : ""}{fmtUsd(stats.unrealised)}
                    </dd>
                  </div>
                  <div className="flex justify-between"><dt className="text-ink3">Realised P&L</dt><dd className="font-mono font-medium tabular-nums text-ink">{fmtUsd(stats.realised)}*</dd></div>
                  <div className="flex justify-between"><dt className="text-ink3">Wins / losses (paper, unrealised)</dt><dd className="font-mono font-medium tabular-nums text-ink">{stats.wins}W / {stats.losses}L</dd></div>
                  <div className="flex justify-between"><dt className="text-ink3">Best copied trade</dt><dd className={`font-mono font-medium tabular-nums ${stats.best !== null && stats.best >= 0 ? "text-up" : "text-down"}`}>{stats.best !== null ? `${stats.best >= 0 ? "+" : ""}${fmtUsd(stats.best)}` : "—"}</dd></div>
                  <div className="flex justify-between"><dt className="text-ink3">Worst copied trade</dt><dd className={`font-mono font-medium tabular-nums ${stats.worst !== null && stats.worst >= 0 ? "text-up" : "text-down"}`}>{stats.worst !== null ? `${stats.worst >= 0 ? "+" : ""}${fmtUsd(stats.worst)}` : "—"}</dd></div>
                </dl>
              )}
              <p className="mt-3 text-xs leading-relaxed text-ink3">
                <span className="font-medium text-ink2">Rule:</span> {leader.rule}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-ink3">
          * Realised P&L per leader isn&apos;t tracked yet — when a copied position is sold, the sale is recorded as
          manual / stop / target, not under the leader&apos;s name, so it can&apos;t be attributed. Unrealised P&L above
          is live and per copied trade.
        </p>
      </div>

      {/* Strategies compared — all 12 */}
      <div className="mt-8">
        <h2 className="section-title">Follow a strategy</h2>
        <p className="mt-1 text-sm text-ink2">
          All 12 strategies, same columns, same window: <span className="font-medium text-ink">{windowLabel}</span>. Each row is a
          lead to follow — the Top 3 are tracked live from your copied trades; the other 9 show honestly what is
          measurable today.
        </p>

        {ranked.length > 0 && bestStrategy && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="card">
              <p className="stat-label">Ahead so far (paper P&amp;L)</p>
              <p className="mt-1 font-mono text-lg font-medium tabular-nums text-ink">
                {bestStrategy.name} — {bestStrategy.total >= 0 ? "+" : ""}{fmtUsd(bestStrategy.total)} on {bestStrategy.trades} trade(s)
              </p>
            </div>
            <div className="card">
              <p className="stat-label">Behind so far (paper P&amp;L)</p>
              {worstStrategy ? (
                <p className="mt-1 font-mono text-lg font-medium tabular-nums text-ink">
                  {worstStrategy.name} — {worstStrategy.total >= 0 ? "+" : ""}{fmtUsd(worstStrategy.total)} on {worstStrategy.trades} trade(s)
                </p>
              ) : (
                <p className="mt-1 text-sm text-ink2">Only one strategy has paper trades so far — nothing to compare against yet.</p>
              )}
            </div>
          </div>
        )}
        {ranked.length === 0 && (
          <p className="mt-4 rounded-xl border border-line bg-deep p-4 text-sm text-ink2">
            No paper trades under any strategy yet — copy a signal or place a paper trade to start the ranking.
          </p>
        )}
        <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-warn">
          <IconAlert className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
          <span>Paper, small sample, untested — this is not a ranking to bet on. A strategy with 10 trades and one with
          0 trades cannot be compared; the table shows the sample size so you can see that.</span>
        </p>

        <div className="mt-4 overflow-x-auto rounded-2xl border border-line bg-card">
          <table className="w-full min-w-[1180px] text-left text-sm">
            <thead>
              <tr className="table-head">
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
                <tr key={r.id} className="table-row">
                  <td className="px-3 py-2">
                    <p className="font-medium text-ink">{r.name}</p>
                    <p className="text-xs text-ink3">{r.group}</p>
                  </td>
                  <td className="max-w-[220px] px-3 py-2 text-ink2">{r.live}</td>
                  <td className="px-3 py-2 font-mono font-medium tabular-nums text-ink">{r.score !== null ? `${r.score}/100` : "—"}</td>
                  <td className="px-3 py-2 font-mono tabular-nums text-ink2">{r.trades > 0 ? r.trades : "No trades yet"}</td>
                  <td className="px-3 py-2 font-mono tabular-nums text-ink2">{r.inUsd !== null ? fmtUsd(r.inUsd) : "—"}</td>
                  <td className="px-3 py-2 font-mono tabular-nums text-ink2">{r.currentValue !== null ? fmtUsd(r.currentValue) : "—"}</td>
                  <td className="px-3 py-2 font-mono tabular-nums text-ink2">{r.realised !== null ? fmtUsd(r.realised) : "—"}</td>
                  <td className={`px-3 py-2 font-mono font-medium tabular-nums ${r.unrealised !== null && r.unrealised >= 0 ? "text-up" : r.unrealised !== null ? "text-down" : "text-ink2"}`}>
                    {r.unrealised !== null ? `${r.unrealised >= 0 ? "+" : ""}${fmtUsd(r.unrealised)}` : "—"}
                  </td>
                  <td className="px-3 py-2 font-mono tabular-nums text-ink2">{r.wins !== null && r.losses !== null ? `${r.wins}W / ${r.losses}L` : "—"}</td>
                  <td className={`px-3 py-2 font-mono font-medium tabular-nums ${r.best !== null && r.best >= 0 ? "text-up" : r.best !== null ? "text-down" : "text-ink2"}`}>
                    {r.best !== null ? `${r.best >= 0 ? "+" : ""}${fmtUsd(r.best)}` : "—"}
                  </td>
                  <td className={`px-3 py-2 font-mono font-medium tabular-nums ${r.worst !== null && r.worst >= 0 ? "text-up" : r.worst !== null ? "text-down" : "text-ink2"}`}>
                    {r.worst !== null ? `${r.worst >= 0 ? "+" : ""}${fmtUsd(r.worst)}` : "—"}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Link href={r.actionHref} className="whitespace-nowrap text-sm font-medium text-accent-ink hover:underline">
                      {r.actionLabel}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-ink3">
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
          <h2 className="section-title">Your portfolio — live</h2>
          <Link href="/paper" className="text-sm font-medium text-accent-ink hover:underline">Open Paper Trading →</Link>
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="card">
            <h3 className="font-medium text-ink">Your money over time</h3>
            {hist.length < 2 ? (
              <p className="mt-2 text-sm text-ink3">No trades yet — your chart grows as you trade. Starting value $10,000.</p>
            ) : (
              <>
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="mt-3 h-36 w-full">
                  <line x1="0" y1="25" x2="100" y2="25" stroke="#ededed" strokeOpacity="0.08" strokeWidth="0.4" vectorEffect="non-scaling-stroke" />
                  <line x1="0" y1="50" x2="100" y2="50" stroke="#ededed" strokeOpacity="0.08" strokeWidth="0.4" vectorEffect="non-scaling-stroke" />
                  <line x1="0" y1="75" x2="100" y2="75" stroke="#ededed" strokeOpacity="0.08" strokeWidth="0.4" vectorEffect="non-scaling-stroke" />
                  <polygon points={areaPoints} fill="#10b981" fillOpacity="0.08" />
                  <polyline points={linePoints} fill="none" stroke="#10b981" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
                </svg>
                <p className="mt-1 flex justify-between font-mono text-xs tabular-nums text-ink3">
                  <span>Start {fmtUsd(hist[0]?.value ?? STARTING_CASH)}</span>
                  <span>Now {fmtUsd(value)}</span>
                </p>
              </>
            )}
            <p className="mt-1 font-mono text-xs tabular-nums text-ink3">
              Range {fmtUsd(minV)} – {fmtUsd(maxV)} · {hist.length} recorded point(s).
            </p>
          </div>
          <div className="card">
            <h3 className="font-medium text-ink">Where your money is</h3>
            {allocTotal <= 0 ? (
              <p className="mt-2 text-sm text-ink3">All cash — buy something in Paper Trading to see your allocation.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {alloc.map((a) => {
                  const pct = allocTotal > 0 ? (a.value / allocTotal) * 100 : 0;
                  return (
                    <li key={a.label}>
                      <div className="flex justify-between text-sm">
                        <span className="text-ink2">{a.label}</span>
                        <span className="font-mono font-medium tabular-nums text-ink">{fmtUsd(a.value)} <span className="font-normal text-ink3">({pct.toFixed(1)}%)</span></span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded bg-ink/10">
                        <div className={`h-full rounded ${a.color}`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-3 text-xs text-ink3">Bars are shares of your live portfolio value ({fmtUsd(value)}). Futures show margin + live P&amp;L, not the full notional.</p>
          </div>
        </div>

        {/* Open positions */}
        <div className="card mt-6">
          <h3 className="font-medium text-ink">Your open positions — live P&amp;L</h3>
          {Object.keys(state.holdings).length === 0 && state.futures.length === 0 ? (
            <p className="mt-2 text-sm text-ink3">No open positions. Place a paper trade to start tracking one here.</p>
          ) : (
            <>
              {Object.keys(state.holdings).length > 0 && (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead>
                      <tr className="table-head">
                        <th className="py-2">Coin</th>
                        <th className="py-2">You own</th>
                        <th className="py-2">Avg cost</th>
                        <th className="py-2">Live price</th>
                        <th className="py-2">Value</th>
                        <th className="py-2">You&apos;re up / down</th>
                        <th className="py-2">Stop / target</th>
                        <th className="py-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(state.holdings).map(([sym, h]) => {
                        const p = prices[sym] ?? 0;
                        const pnlH = h.qty * (p - h.avgCost);
                        const pnlPctH = h.avgCost > 0 ? ((p - h.avgCost) / h.avgCost) * 100 : 0;
                        return (
                          <tr key={sym} className="table-row">
                            <td className="py-2 font-medium text-ink">{sym.replace("USDT", "")}</td>
                            <td className="py-2 font-mono tabular-nums text-ink2">{h.qty.toFixed(6)}</td>
                            <td className="py-2 font-mono tabular-nums text-ink2">{fmtUsd(h.avgCost, 2)}</td>
                            <td className="py-2 font-mono tabular-nums text-ink2">{p ? fmtP(p) : "—"}</td>
                            <td className="py-2 font-mono tabular-nums text-ink">{fmtUsd(h.qty * p)}</td>
                            <td className={`py-2 font-mono font-medium tabular-nums ${pnlH >= 0 ? "text-up" : "text-down"}`}>
                              {pnlH >= 0 ? "+" : ""}{fmtUsd(pnlH)} <span className="font-normal">({fmtPct(pnlPctH)})</span>
                            </td>
                            <td className="py-2 font-mono text-xs tabular-nums text-ink3">
                              {h.stop ? `Stop ${fmtP(h.stop)} · ` : "No stop · "}{h.target ? `Target ${fmtP(h.target)}` : "No target"}
                            </td>
                            <td className="py-2 text-right">
                              <button onClick={() => closeSpot(sym)} className="inline-flex h-8 items-center rounded-lg bg-down/15 px-3 text-xs font-medium text-down transition-colors duration-150 hover:bg-down/25">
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
                      <tr className="table-head">
                        <th className="py-2">Coin / side</th>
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
                          <tr key={pos.id} className="table-row">
                            <td className="py-2 font-medium text-ink">
                              {pos.symbol.replace("USDT", "")}{" "}
                              <span className={pos.side === "LONG" ? "text-up" : "text-down"}>{pos.side} {pos.leverage}x</span>
                            </td>
                            <td className="py-2 font-mono tabular-nums text-ink2">{fmtP(pos.entryPrice)}</td>
                            <td className="py-2 font-mono tabular-nums text-ink2">{fmtP(p)}</td>
                            <td className="py-2 font-mono tabular-nums text-ink">{fmtUsd(pos.margin)}</td>
                            <td className="py-2 font-mono font-medium tabular-nums text-down">{fmtP(futuresLiqPrice(pos))}</td>
                            <td className={`py-2 font-mono font-medium tabular-nums ${pnlF >= 0 ? "text-up" : "text-down"}`}>
                              {pnlF >= 0 ? "+" : ""}{fmtUsd(pnlF)} <span className="font-normal">({fmtPct(pnlPctF)} of margin)</span>
                            </td>
                            <td className="py-2 text-right">
                              <button onClick={() => closeFutures(pos.id)} className="inline-flex h-8 items-center rounded-lg bg-down/15 px-3 text-xs font-medium text-down transition-colors duration-150 hover:bg-down/25">
                                Close
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <p className="mt-2 text-xs text-ink3">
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
          <h2 className="section-title">Market right now</h2>
          <Link href="/winners" className="text-sm font-medium text-accent-ink hover:underline">Full Winners board →</Link>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div className="card">
            <p className="stat-label">Winning today</p>
            {winner ? (
              <>
                <p className="mt-1 font-mono text-2xl font-medium tabular-nums text-up">{winner.coin.base}</p>
                <p className="mt-1 font-mono text-sm tabular-nums text-ink2">{fmtPct(winner.change24hPct)} in 24h · live {winner.livePrice ? fmtP(winner.livePrice) : "…"}</p>
                <p className="mt-1 text-xs text-ink3">Highest 24h change of the 10 coins — not a buy signal on its own.</p>
              </>
            ) : (
              <p className="mt-1 text-sm text-ink3">Loading…</p>
            )}
          </div>
          <div className="card">
            <p className="stat-label">Losing today</p>
            {loser ? (
              <>
                <p className="mt-1 font-mono text-2xl font-medium tabular-nums text-down">{loser.coin.base}</p>
                <p className="mt-1 font-mono text-sm tabular-nums text-ink2">{fmtPct(loser.change24hPct)} in 24h · live {loser.livePrice ? fmtP(loser.livePrice) : "…"}</p>
                <p className="mt-1 text-xs text-ink3">Lowest 24h change of the 10 coins — a fall is not automatically a buy either.</p>
              </>
            ) : (
              <p className="mt-1 text-sm text-ink3">Loading…</p>
            )}
          </div>
          <div className="card">
            <p className="stat-label">Top analyser scores right now</p>
            {topScores.length === 0 ? (
              <p className="mt-2 text-sm text-ink3">Scores still loading…</p>
            ) : (
              <ul className="mt-2 space-y-1.5 text-sm">
                {topScores.map((r, i) => (
                  <li key={r.coin.symbol} className="flex justify-between">
                    <span className="text-ink2"><span className="meta">0{i + 1}</span> {r.coin.base}</span>
                    <span className="font-mono font-medium tabular-nums text-ink">{r.score}/100 <span className="font-normal text-ink3">· 24h {fmtPct(r.change24hPct)}</span></span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        {topSuggestion && (
          <div className="card mt-4">
            <p className="text-sm text-accent-ink">Top &quot;Invest here&quot; idea right now</p>
            <p className="mt-1 font-medium text-ink">
              {topSuggestion.base} · {topSuggestion.direction} · {STRATEGY_LABELS[topSuggestion.strategy]} · score <span className="font-mono tabular-nums">{topSuggestion.score}/100</span>
            </p>
            <p className="mt-1 text-sm text-ink2">
              Entry <span className="font-mono tabular-nums">{fmtP(topSuggestion.entryLow)} – {fmtP(topSuggestion.entryHigh)}</span> · Stop <span className="font-mono tabular-nums">{fmtP(topSuggestion.stop)}</span> ·
              Target 1 <span className="font-mono tabular-nums">{fmtP(topSuggestion.target1)} ({topSuggestion.target1R}R)</span> · {topSuggestion.reasoning[0]}
            </p>
            <Link href="/paper" className="btn-primary mt-3">
              Trade it in Paper Trading →
            </Link>
            <p className="mt-2 text-xs text-warn">Paper only · untested · not financial advice — never a guarantee.</p>
          </div>
        )}
      </div>

      {/* Activity feed */}
      <div className="card mt-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="section-title">Activity — your latest trades</h2>
          <Link href="/paper" className="text-sm font-medium text-accent-ink hover:underline">Full history in Paper Trading →</Link>
        </div>
        {state.trades.length === 0 ? (
          <p className="mt-2 text-sm text-ink3">No trades yet. Copy a leader signal or place a paper trade and it shows up here instantly.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {state.trades.slice(0, 15).map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-deep p-3 text-sm">
                <p className="font-mono tabular-nums text-ink2">
                  <span className={`font-medium ${t.side === "BUY" || t.side === "LONG" ? "text-up" : "text-down"}`}>{t.side}</span>{" "}
                  {t.qty.toFixed(6)} {t.symbol.replace("USDT", "")} at {fmtUsd(t.price, 2)} · {fmtUsd(t.total)} · fee {fmtUsd(t.fee)}
                  {t.kind === "futures" ? ` · Futures${t.leverage ? ` ${t.leverage}x` : ""}` : " · Spot"}
                </p>
                <p className="meta">
                  {t.source === "manual" ? "Manual" : t.source === "stop" ? "Stop hit" : t.source === "target" ? "Target hit" : `Copied from ${t.source}`} · {timeLabel(t.time)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* How tracking works */}
      <div className="card mt-6">
        <h2 className="section-title">How tracking works</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-ink2">
          <li>Everything here is <span className="font-medium text-ink">paper</span>: virtual $10,000, real live prices, no real money.</li>
          <li>All of it is saved in <span className="font-medium text-ink">this browser only</span> (localStorage) — a different browser or device starts from $10,000 again.</li>
          <li>Leader results come from <span className="font-medium text-ink">your copied trades</span> — trades you booked by pressing &quot;Copy latest signal&quot;. They are not a real trader&apos;s history, and a win here is paper / unrealised until you sell.</li>
          <li>Strategies with no trades show &quot;No trades yet&quot; honestly. No win rate or return is ever invented for them.</li>
          <li>Signals re-evaluate every 30 seconds; prices stream live. If the badge says Reconnecting or Offline, the numbers below it are the last known values, not live ones.</li>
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
