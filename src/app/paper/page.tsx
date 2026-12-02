"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import RequireAuth from "@/components/RequireAuth";
import TradingViewChart from "@/components/TradingViewChart";
import Link from "next/link";
import { useLiveTickers, fetchFunding } from "@/lib/live";
import {
  COINS,
  COPY_KEY,
  PAPER_FEE_PCT,
  PAPER_KEY,
  PAPER_PREFILL_KEY,
  STARTING_CASH,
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
  type CopyFollow,
  type PaperFuturesPosition,
  type PaperPrefill,
  type PaperState,
} from "@/lib/crypto";
import {
  STRATEGY_LABELS,
  buildSignal,
  evaluateStatus,
  isSymbolWatched,
  loadSignalWatchlist,
  saveSignalWatchlist,
  type Signal,
  type WatchlistEntry,
} from "@/lib/signals";

const LEVELS = [1, 2, 3, 5, 10];

function loadPaper(): PaperState {
  try {
    const raw = localStorage.getItem(PAPER_KEY);
    if (raw) return normalizePaper(JSON.parse(raw) as unknown);
  } catch {
    // fall through
  }
  return emptyPaper();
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

/** Sell `qty` of a spot holding into the draft state. Returns a message or null. */
function spotSellDraft(next: PaperState, symbol: string, qty: number, price: number, source: string): string | null {
  const h = next.holdings[symbol];
  if (!h || h.qty + 1e-12 < qty) return null;
  const notional = qty * price;
  const fee = notional * PAPER_FEE_PCT;
  const realised = qty * (price - h.avgCost);
  next.realisedPnl += realised;
  h.qty -= qty;
  if (h.qty < 1e-8) delete next.holdings[symbol];
  next.cash += notional - fee;
  next.trades.unshift({ id: uid(), time: Date.now(), symbol, side: "SELL", qty, price, fee, total: notional, source, kind: "spot" });
  return `Sold ${qty.toFixed(6)} ${symbol.replace("USDT", "")} at ${fmtP(price)} — realised P&L ${fmtUsd(realised)} (fee ${fmtUsd(fee)}). Paper only.`;
}

/** Close a futures position into the draft state. Returns a message or null. */
function futuresCloseDraft(next: PaperState, pos: PaperFuturesPosition, price: number, source: string): string | null {
  const pnl = futuresPnl(pos, price);
  const closeNotional = pos.qty * price;
  const closeFee = closeNotional * PAPER_FEE_PCT;
  next.cash += pos.margin + pnl - closeFee;
  next.realisedPnl += pnl;
  next.futures = next.futures.filter((p) => p.id !== pos.id);
  next.trades.unshift({
    id: uid(),
    time: Date.now(),
    symbol: pos.symbol,
    side: pos.side === "LONG" ? "CLOSE LONG" : "CLOSE SHORT",
    qty: pos.qty,
    price,
    fee: closeFee,
    total: closeNotional,
    source,
    kind: "futures",
    leverage: pos.leverage,
  });
  return `Closed ${pos.side} ${pos.qty.toFixed(6)} ${pos.symbol.replace("USDT", "")} (${pos.leverage}x) at ${fmtP(price)} — P&L ${fmtUsd(pnl)} (fee ${fmtUsd(closeFee)}). Paper only.`;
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

function PaperPageInner() {
  const [state, setState] = useState<PaperState>(emptyPaper);
  const [loaded, setLoaded] = useState(false);
  const [msg, setMsg] = useState("");
  const [follows, setFollows] = useState<CopyFollow[]>([]);

  // Order form
  const [selSymbol, setSelSymbol] = useState("BTCUSDT");
  const [mode, setMode] = useState<"spot" | "futures">("spot");
  const [spotSide, setSpotSide] = useState<"BUY" | "SELL">("BUY");
  const [futSide, setFutSide] = useState<"LONG" | "SHORT">("LONG");
  const [lev, setLev] = useState(1);
  const [amtMode, setAmtMode] = useState<"usd" | "qty">("usd");
  const [amount, setAmount] = useState("");
  const [stopIn, setStopIn] = useState("");
  const [targetIn, setTargetIn] = useState("");
  const formRef = useRef<HTMLDivElement | null>(null);
  // The watchlist section: scrolled into view after an add, so the tap has
  // immediate visible feedback (previously the only confirmation rendered
  // near the top of the page, far above the button).
  const watchlistRef = useRef<HTMLDivElement | null>(null);

  // Stop / target editing on open positions: key "spot:SYMBOL" | "fut:ID"
  const [posEdits, setPosEdits] = useState<Record<string, { stop: string; target: string }>>({});

  // Suggestions (analyser scores + Signals)
  const [suggestions, setSuggestions] = useState<Signal[]>([]);
  const [sugLoading, setSugLoading] = useState(true);
  const [sugError, setSugError] = useState("");
  const [sugGeneratedAt, setSugGeneratedAt] = useState<Date | null>(null);
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>([]);

  // Live prices: Binance WebSocket stream, REST polling fallback — portfolio
  // re-values live, no reload needed.
  const { ticks, status: liveStatus } = useLiveTickers();
  const prices: Record<string, number> = {};
  for (const [sym, t] of Object.entries(ticks)) prices[sym] = t.price;
  const pricesRef = useRef(prices);
  const stateRef = useRef(state);
  // Keep the refs fresh for the interval / auto-stop effects below.
  // Assigned in an effect, not during render. Declared before those effects
  // so it runs first on every commit.
  useEffect(() => {
    pricesRef.current = prices;
    stateRef.current = state;
  });

  useEffect(() => {
    setState(loadPaper());
    try {
      setFollows(JSON.parse(localStorage.getItem(COPY_KEY) ?? "[]") as CopyFollow[]);
    } catch {
      setFollows([]);
    }
    setWatchlist(loadSignalWatchlist());
    // One-time prefill from the Dashboard "Paper trade this" button: apply
    // it to the order form, then clear it so a reload doesn't re-apply it.
    try {
      const raw = localStorage.getItem(PAPER_PREFILL_KEY);
      if (raw) {
        const p = JSON.parse(raw) as PaperPrefill;
        localStorage.removeItem(PAPER_PREFILL_KEY);
        if (p.symbol) setSelSymbol(p.symbol);
        if (p.direction === "Long") {
          setMode("spot");
          setSpotSide("BUY");
        } else if (p.direction === "Short") {
          setMode("futures");
          setFutSide("SHORT");
          setLev(1);
        }
        setAmtMode("usd");
        if (p.amountUsd > 0) setAmount(String(Math.round(p.amountUsd)));
        if (p.stop > 0) setStopIn(String(p.stop));
        if (p.target > 0) setTargetIn(String(p.target));
        setMsg(
          `Pre-filled from the Dashboard top pick — ${p.direction === "Short" ? "1x paper futures short" : "spot buy"}, size ${fmtUsd(p.amountUsd)} (1% risk). Check the numbers, then confirm.`,
        );
        setTimeout(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 100);
      }
    } catch {
      // ignore a bad prefill — the form stays as it was
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(PAPER_KEY, JSON.stringify(state));
  }, [state, loaded]);

  // Live re-valuation snapshot: record portfolio value every 30s while holding.
  useEffect(() => {
    if (!loaded) return;
    const id = setInterval(() => {
      setState((cur) => {
        if (Object.keys(cur.holdings).length === 0 && cur.futures.length === 0) return cur;
        const v = portfolioValue(cur, pricesRef.current);
        const last = cur.equityHistory[cur.equityHistory.length - 1];
        if (last && Math.abs(v - last.value) < 0.01) return cur;
        return { ...cur, equityHistory: [...cur.equityHistory.slice(-200), { t: Date.now(), value: v }] };
      });
    }, 30_000);
    return () => clearInterval(id);
  }, [loaded]);

  // Auto stop / target: paper stops and targets are real — when a live price
  // hits a stop or target on an open position, close it and say so.
  useEffect(() => {
    if (!loaded) return;
    const cur = stateRef.current;
    const p = pricesRef.current;
    const next: PaperState = JSON.parse(JSON.stringify(cur)) as PaperState;
    const msgs: string[] = [];
    let changed = false;
    for (const [sym, h] of Object.entries(cur.holdings)) {
      const price = p[sym];
      if (!price) continue;
      if (h.stop && price <= h.stop) {
        const m = spotSellDraft(next, sym, h.qty, price, "stop");
        if (m) { msgs.push(`🛑 Stop hit on ${sym.replace("USDT", "")} — ${m}`); changed = true; }
      } else if (h.target && price >= h.target) {
        const m = spotSellDraft(next, sym, h.qty, price, "target");
        if (m) { msgs.push(`🎯 Target hit on ${sym.replace("USDT", "")} — ${m}`); changed = true; }
      }
    }
    for (const pos of cur.futures) {
      const price = p[pos.symbol];
      if (!price) continue;
      const stopHit = pos.stop !== null && ((pos.side === "LONG" && price <= pos.stop) || (pos.side === "SHORT" && price >= pos.stop));
      const targetHit = pos.target !== null && ((pos.side === "LONG" && price >= pos.target) || (pos.side === "SHORT" && price <= pos.target));
      if (stopHit) {
        const m = futuresCloseDraft(next, pos, price, "stop");
        if (m) { msgs.push(`🛑 Stop hit — ${m}`); changed = true; }
      } else if (targetHit) {
        const m = futuresCloseDraft(next, pos, price, "target");
        if (m) { msgs.push(`🎯 Target hit — ${m}`); changed = true; }
      }
    }
    if (changed) {
      next.equityHistory = [...next.equityHistory.slice(-200), { t: Date.now(), value: portfolioValue(next, p) }];
      setState(next);
      setMsg(msgs.join(" "));
    }
  }, [ticks, loaded]);

  // --- Suggestions: same engine as /signals (4h), all 10 coins ---
  const loadSuggestions = useCallback(async () => {
    setSugLoading(true);
    setSugError("");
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
      const ok = built.filter((s): s is Signal => s !== null);
      if (ok.length === 0) throw new Error("No signals could be generated.");
      setSuggestions(ok);
      setSugGeneratedAt(new Date());
    } catch {
      setSugError("Could not load suggestions — live data unreachable from here. Try again, or open the Signals page.");
    } finally {
      setSugLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSuggestions();
  }, [loadSuggestions]);

  // --- Derived values (all live) ---
  const value = portfolioValue(state, prices);
  const pnl = value - STARTING_CASH;
  const pnlPct = (pnl / STARTING_CASH) * 100;
  const unreal = unrealisedPnl(state, prices);
  const unrealPct = value > 0 ? (unreal / value) * 100 : 0;
  const spotValue = Object.entries(state.holdings).reduce((a, [sym, h]) => a + h.qty * (prices[sym] ?? 0), 0);
  const marginUsed = futuresMarginUsed(state);
  const invested = spotValue + marginUsed;
  const onePct = value * 0.01;

  // Today's P&L + open positions — the same numbers as the Dashboard top strip.
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const beforeToday = state.equityHistory.filter((h) => h.t < startOfToday.getTime());
  const todayBase = beforeToday.length > 0 ? beforeToday[beforeToday.length - 1].value : STARTING_CASH;
  const todayPnl = value - todayBase;
  const openPositions = Object.keys(state.holdings).length + state.futures.length;
  // Live score per coin, for the watchlist rows (score now vs at publish).
  const scoreBySymbol: Record<string, number> = {};
  for (const s of suggestions) scoreBySymbol[s.symbol] = s.score;

  const selCoin = COINS.find((c) => c.symbol === selSymbol) ?? COINS[0];
  const selPrice = prices[selSymbol] ?? 0;
  const selHolding = state.holdings[selSymbol];
  const selFutures = state.futures.filter((p) => p.symbol === selSymbol);

  // --- Order preview ---
  const amtNum = Number(amount);
  const notional = Number.isFinite(amtNum) && amtNum > 0 ? (amtMode === "usd" ? amtNum : amtNum * selPrice) : 0;
  const qtyPreview = notional > 0 && selPrice > 0 ? notional / selPrice : 0;
  const feePreview = notional * PAPER_FEE_PCT;
  const marginPreview = mode === "futures" ? notional / lev : 0;
  const stopNum = stopIn ? Number(stopIn) : null;
  const targetNum = targetIn ? Number(targetIn) : null;
  const stopValid = stopNum === null || (Number.isFinite(stopNum) && stopNum > 0);
  const targetValid = targetNum === null || (Number.isFinite(targetNum) && targetNum > 0);
  const riskUsd =
    stopNum !== null && selPrice > 0 && qtyPreview > 0
      ? qtyPreview * Math.abs(selPrice - stopNum)
      : null;
  const riskPct = riskUsd !== null && value > 0 ? (riskUsd / value) * 100 : null;
  const maxUsd =
    mode === "spot"
      ? spotSide === "BUY"
        ? state.cash / (1 + PAPER_FEE_PCT)
        : spotValue
      : (state.cash * lev) / (1 + PAPER_FEE_PCT / lev);
  let previewError = "";
  if (notional > 0 && selPrice <= 0) previewError = "Live price not loaded yet — wait a second.";
  else if (notional > 0 && mode === "spot" && spotSide === "BUY" && notional + feePreview > state.cash)
    previewError = `Not enough cash — you need ${fmtUsd(notional + feePreview)} (amount + 0.1% fee), you have ${fmtUsd(state.cash)}.`;
  else if (notional > 0 && mode === "spot" && spotSide === "SELL" && (!selHolding || selHolding.qty + 1e-12 < qtyPreview))
    previewError = `Not enough ${selCoin.base} — you own ${selHolding ? selHolding.qty.toFixed(6) : "0"}.`;
  else if (notional > 0 && mode === "futures" && marginPreview + feePreview > state.cash)
    previewError = `Not enough free cash — margin ${fmtUsd(marginPreview)} + fee ${fmtUsd(feePreview)} needed, you have ${fmtUsd(state.cash)}.`;
  else if (!stopValid) previewError = "Stop price must be a number above 0.";
  else if (!targetValid) previewError = "Target price must be a number above 0.";
  else if (stopNum !== null && mode === "spot" && spotSide === "BUY" && stopNum >= selPrice && selPrice > 0)
    previewError = "For a buy, the stop should be below the current price.";
  else if (stopNum !== null && mode === "futures" && futSide === "LONG" && stopNum >= selPrice && selPrice > 0)
    previewError = "For a long, the stop should be below the current price.";
  else if (stopNum !== null && mode === "futures" && futSide === "SHORT" && stopNum <= selPrice && selPrice > 0)
    previewError = "For a short, the stop should be above the current price.";
  const canTrade = notional > 0 && selPrice > 0 && !previewError;

  function recordEquity(next: PaperState) {
    const v = portfolioValue(next, pricesRef.current);
    next.equityHistory = [...next.equityHistory.slice(-200), { t: Date.now(), value: v }];
  }

  function executeOrder() {
    if (!canTrade) {
      setMsg(previewError || "Enter an amount first.");
      return;
    }
    const price = selPrice;
    const next: PaperState = JSON.parse(JSON.stringify(state)) as PaperState;
    if (mode === "spot") {
      if (spotSide === "BUY") {
        const h = next.holdings[selSymbol] ?? { qty: 0, avgCost: 0 };
        h.avgCost = (h.qty * h.avgCost + qtyPreview * price) / (h.qty + qtyPreview);
        h.qty += qtyPreview;
        if (stopNum !== null) h.stop = stopNum;
        if (targetNum !== null) h.target = targetNum;
        next.holdings[selSymbol] = h;
        next.cash -= notional + feePreview;
        next.trades.unshift({ id: uid(), time: Date.now(), symbol: selSymbol, side: "BUY", qty: qtyPreview, price, fee: feePreview, total: notional, source: "manual", kind: "spot" });
        setMsg(`Bought ${qtyPreview.toFixed(6)} ${selCoin.base} at ${fmtP(price)} — fee ${fmtUsd(feePreview)}.${stopNum !== null ? ` Stop set at ${fmtP(stopNum)} — paper will auto-sell if it hits.` : ""} Paper only.`);
      } else {
        const m = spotSellDraft(next, selSymbol, qtyPreview, price, "manual");
        if (!m) {
          setMsg(`Not enough ${selCoin.base} — you own ${selHolding ? selHolding.qty.toFixed(6) : "0"}.`);
          return;
        }
        setMsg(m);
      }
    } else {
      // Futures (paper only): margin = notional / leverage, locked from cash.
      const pos: PaperFuturesPosition = {
        id: uid(),
        symbol: selSymbol,
        side: futSide,
        qty: qtyPreview,
        entryPrice: price,
        margin: marginPreview,
        leverage: lev,
        stop: stopNum,
        target: targetNum,
        openedAt: Date.now(),
        source: "manual",
      };
      next.cash -= marginPreview + feePreview;
      next.futures.push(pos);
      next.trades.unshift({ id: uid(), time: Date.now(), symbol: selSymbol, side: futSide, qty: qtyPreview, price, fee: feePreview, total: notional, source: "manual", kind: "futures", leverage: lev });
      setMsg(
        `Opened ${futSide} ${qtyPreview.toFixed(6)} ${selCoin.base} at ${fmtP(price)} — ${lev}x, margin locked ${fmtUsd(marginPreview)}, fee ${fmtUsd(feePreview)}. ` +
          `Rough liquidation price ${fmtP(futuresLiqPrice(pos))} (estimate only). Paper only — no real money, no funding fees charged.`,
      );
    }
    recordEquity(next);
    setState(next);
    setAmount("");
    setStopIn("");
    setTargetIn("");
  }

  function closeSpot(symbol: string) {
    const h = state.holdings[symbol];
    const price = prices[symbol];
    if (!h || !price) return;
    const next: PaperState = JSON.parse(JSON.stringify(state)) as PaperState;
    const m = spotSellDraft(next, symbol, h.qty, price, "manual");
    if (!m) return;
    recordEquity(next);
    setState(next);
    setMsg(m);
  }

  function closeFutures(id: string) {
    const pos = state.futures.find((p) => p.id === id);
    const price = pos ? prices[pos.symbol] : 0;
    if (!pos || !price) return;
    const next: PaperState = JSON.parse(JSON.stringify(state)) as PaperState;
    const m = futuresCloseDraft(next, pos, price, "manual");
    if (!m) return;
    recordEquity(next);
    setState(next);
    setMsg(m);
  }

  function saveLevels(kind: "spot" | "fut", key: string, symbol: string, posId?: string) {
    const edit = posEdits[key];
    if (!edit) return;
    const stop = edit.stop.trim() === "" ? null : Number(edit.stop);
    const target = edit.target.trim() === "" ? null : Number(edit.target);
    if ((stop !== null && (!Number.isFinite(stop) || stop <= 0)) || (target !== null && (!Number.isFinite(target) || target <= 0))) {
      setMsg("Stop / target must be a price above 0, or left blank to remove.");
      return;
    }
    const next: PaperState = JSON.parse(JSON.stringify(state)) as PaperState;
    if (kind === "spot") {
      const h = next.holdings[symbol];
      if (!h) return;
      h.stop = stop;
      h.target = target;
    } else {
      const p = next.futures.find((x) => x.id === posId);
      if (!p) return;
      p.stop = stop;
      p.target = target;
    }
    setState(next);
    setMsg(`Stop / target updated for ${symbol.replace("USDT", "")}. Paper will auto-close the position if a level hits.`);
  }

  function reset() {
    if (!confirm("Reset paper trading? This clears all spot holdings, futures positions, trades and P&L and restores $10,000 virtual USDT.")) return;
    setState(emptyPaper());
    setMsg("Paper portfolio reset to $10,000 virtual USDT.");
  }

  // --- Suggestions actions ---
  function prefillFromSignal(s: Signal) {
    setSelSymbol(s.symbol);
    if (s.direction === "Long") {
      setMode("spot");
      setSpotSide("BUY");
      setAmtMode("usd");
      setAmount(String(Math.round(s.positionSizeUsd)));
      setStopIn(s.stop > 0 ? String(s.stop.toFixed(priceDigits(s.stop))) : "");
      setTargetIn(s.target1 > 0 ? String(s.target1.toFixed(priceDigits(s.target1))) : "");
      setMsg(`Pre-filled a spot buy for ${s.base} from the signal — size ${fmtUsd(s.positionSizeUsd)} (1% risk), stop ${fmtP(s.stop)}, target ${fmtP(s.target1)}. Check the numbers, then confirm.`);
    } else if (s.direction === "Short") {
      setMode("futures");
      setFutSide("SHORT");
      setLev(1);
      setAmtMode("usd");
      setAmount(String(Math.round(s.positionSizeUsd)));
      setStopIn(s.stop > 0 ? String(s.stop.toFixed(priceDigits(s.stop))) : "");
      setTargetIn(s.target1 > 0 ? String(s.target1.toFixed(priceDigits(s.target1))) : "");
      setMsg(`Pre-filled a 1x paper futures SHORT for ${s.base} from the signal — size ${fmtUsd(s.positionSizeUsd)} (1% risk), stop ${fmtP(s.stop)}, target ${fmtP(s.target1)}. Spot can't short, so this uses paper futures. Check the numbers, then confirm.`);
    }
    setTimeout(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }

  // --- Watchlist actions ---
  // ROOT CAUSE (verified in code, Dec 2026): the old handler DID save — same
  // key on read and write, no wiping effect — but the tap looked dead: the
  // button never changed state (tapping again silently added a DUPLICATE,
  // fresh uid each time), the only confirmation was the `msg` banner rendered
  // near the TOP of the page while the button sits at the bottom, and the
  // watchlist section only appeared below the fold with no scroll to it.
  // Fixed: one entry per coin, the button flips to "✓ Watching", the section
  // is always visible, and the page scrolls to it on add.
  function addToWatchlist(s: Signal) {
    if (isSymbolWatched(watchlist, s.symbol)) {
      setMsg(`${s.base} is already on your paper watchlist — see it live below.`);
      setTimeout(() => watchlistRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
      return;
    }
    const entry: WatchlistEntry = {
      id: uid(),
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
          ? "Short idea — paper portfolio is long-only in spot, so this is tracked on the watchlist (or trade it as a 1x paper futures short above)."
          : s.direction === "Range"
            ? "Range / grid idea — tracked on the watchlist; grid buys/sells happen inside the range."
            : "Watch idea — no trade yet; tracked until a setup forms.",
    };
    const next = [entry, ...watchlist];
    setWatchlist(next);
    saveSignalWatchlist(next);
    setMsg(`Added ${s.base} (${s.direction} · ${STRATEGY_LABELS[s.strategy]}) to your paper watchlist with its entry, stop and targets.`);
    setTimeout(() => watchlistRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }

  function removeWatchlist(id: string) {
    const next = watchlist.filter((w) => w.id !== id);
    setWatchlist(next);
    saveSignalWatchlist(next);
  }

  function removeWatchlistBySymbol(symbol: string) {
    const next = watchlist.filter((w) => w.symbol !== symbol);
    setWatchlist(next);
    saveSignalWatchlist(next);
    setMsg(`Removed ${symbol.replace("USDT", "")} from your paper watchlist.`);
  }

  const topSuggestions = suggestions
    .filter((s) => s.direction !== "Watch")
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  const otherSuggestions = suggestions
    .filter((s) => !topSuggestions.some((t) => t.id === s.id))
    .sort((a, b) => b.score - a.score);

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

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-3xl font-black text-white">Paper Trading</h1>
      <p className="mt-2 text-sm">
        <Link href="/dashboard" className="font-bold text-emerald-400 hover:underline">View live dashboard →</Link>
        <span className="text-zinc-500"> — track your portfolio, leaders and every strategy in real time.</span>
      </p>
      <p className="mt-1 text-zinc-400">
        Virtual $10,000 USDT, real live prices. Spot and paper futures, with stops, targets and live P&L. No real
        money, no live trading. Prove a strategy for 30+ days before risking a dollar. Paper fee: 0.1% per trade.
      </p>

      <p className="mt-3 text-xs">
        <span className={`rounded-full px-2.5 py-1 font-bold ${liveStatus === "LIVE" ? "bg-emerald-500/15 text-emerald-300" : liveStatus === "RECONNECTING" ? "bg-amber-500/15 text-amber-300" : "bg-red-500/15 text-red-300"}`}>
          {liveStatus === "LIVE" ? "● LIVE — prices streaming, portfolio re-values live" : liveStatus === "RECONNECTING" ? "◐ RECONNECTING — polling every 8s" : "○ OFFLINE"}
        </span>
      </p>

      {/* Results — dashboard-style strip, first thing under the header */}
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
        {[
          { label: "Portfolio value (live)", value: fmtUsd(value), sub: "Cash + what you own + futures margin & P&L", tone: "text-white" },
          { label: "Cash — free to trade", value: fmtUsd(state.cash), sub: "Margin for futures is already set aside", tone: "text-white" },
          { label: "Invested", value: fmtUsd(invested), sub: `Spot ${fmtUsd(spotValue)} · Futures margin ${fmtUsd(marginUsed)}`, tone: "text-white" },
          { label: "Total P&L", value: `${pnl >= 0 ? "+" : ""}${fmtUsd(pnl)} (${fmtPct(pnlPct)})`, sub: `Realised ${fmtUsd(state.realisedPnl)} · started at ${fmtUsd(STARTING_CASH)}`, tone: pnl >= 0 ? "text-emerald-400" : "text-red-400" },
          { label: "Today's P&L", value: `${todayPnl >= 0 ? "+" : ""}${fmtUsd(todayPnl)}`, sub: "Since midnight, live — resets daily", tone: todayPnl >= 0 ? "text-emerald-400" : "text-red-400" },
          { label: "Open positions", value: String(openPositions), sub: `${Object.keys(state.holdings).length} spot · ${state.futures.length} futures`, tone: "text-white" },
          { label: "Unrealised P&L — you're up/down", value: `${unreal >= 0 ? "+" : ""}${fmtUsd(unreal)} (${fmtPct(unrealPct)})`, sub: "Open positions only — changes every second with price", tone: unreal >= 0 ? "text-emerald-400" : "text-red-400" },
          { label: "Margin used (futures)", value: fmtUsd(marginUsed), sub: state.futures.length === 0 ? "No open futures positions" : `${state.futures.length} open futures position(s)`, tone: "text-white" },
        ].map((s) => (
          <div key={s.label} className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 shadow-md shadow-black/30">
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{s.label}</p>
            <p className={`mt-1 text-xl font-black ${s.tone}`}>{s.value}</p>
            <p className="mt-0.5 text-xs text-zinc-500">{s.sub}</p>
          </div>
        ))}
      </div>

      {msg && <p className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200">{msg}</p>}

      {/* Honesty banner */}
      <div className="mt-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm leading-relaxed text-amber-200 shadow-md shadow-black/30">
        <p className="font-bold">PAPER / EDUCATIONAL ONLY — NOT financial advice. No real money, no API keys, no backend.</p>
        <p className="mt-1">
          Everything here is simulated and saved in this browser only. Suggestions are <b>UNTESTED</b> — never a
          guarantee. Futures here are paper-only: no funding fees are charged, and the liquidation price is a rough
          estimate. Leverage is never recommended.
        </p>
      </div>

      {/* How paper trading works — collapsible, now below the results */}
      <details open className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30">
        <summary className="cursor-pointer font-bold text-white">
          How paper trading works <span className="font-normal text-zinc-500">(tap to hide / show)</span>
        </summary>
        <ol className="mt-3 grid gap-3 text-sm text-zinc-300 sm:grid-cols-2 lg:grid-cols-4">
          <li className="rounded-xl bg-zinc-950 p-3"><b className="text-emerald-300">1. Pick a coin</b> — the chart and order form follow it. Prices are live from Binance.</li>
          <li className="rounded-xl bg-zinc-950 p-3"><b className="text-emerald-300">2. Place a paper trade</b> — Spot if you want to own the coin, Futures (paper) to long or short it. Set a stop and a target.</li>
          <li className="rounded-xl bg-zinc-950 p-3"><b className="text-emerald-300">3. Watch it live</b> — your value, P&L and equity curve update as prices move. Stops and targets auto-close the position.</li>
          <li className="rounded-xl bg-zinc-950 p-3"><b className="text-emerald-300">4. Learn, don&apos;t chase</b> — a stop is your safety net. If the stop hits, you lose only what the preview said — nothing more.</li>
        </ol>
      </details>

      {/* Equity curve + allocation */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30">
          <h2 className="font-bold text-white">Your money over time</h2>
          {hist.length < 2 ? (
            <p className="mt-2 text-sm text-zinc-500">No trades yet — your chart grows as you trade. Starting value $10,000.</p>
          ) : (
            <>
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="mt-3 h-36 w-full">
                <defs>
                  <linearGradient id="eqFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <polygon points={areaPoints} fill="url(#eqFill)" />
                <polyline points={linePoints} fill="none" stroke="#10b981" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
              </svg>
              <p className="mt-1 flex justify-between text-xs text-zinc-500">
                <span>Start {fmtUsd(hist[0]?.value ?? STARTING_CASH)}</span>
                <span>Now {fmtUsd(value)}</span>
              </p>
            </>
          )}
          <p className="mt-1 text-xs text-zinc-500">
            Range {fmtUsd(minV)} – {fmtUsd(maxV)} · {hist.length} recorded point(s) · a new point is saved every 30s while you hold, and on every trade.
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30">
          <h2 className="font-bold text-white">Where your money is</h2>
          {allocTotal <= 0 ? (
            <p className="mt-2 text-sm text-zinc-500">All cash — buy something above to see your allocation.</p>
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

      {/* Chart + order form */}
      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <div className="no-scrollbar mb-3 flex gap-2 overflow-x-auto pb-1">
            {COINS.map((c) => {
              const p = prices[c.symbol];
              return (
                <button
                  key={c.symbol}
                  onClick={() => setSelSymbol(c.symbol)}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-bold transition-all ${
                    selSymbol === c.symbol
                      ? "border-emerald-400 bg-emerald-500 text-zinc-950 shadow-md shadow-emerald-500/30"
                      : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600 hover:text-white"
                  }`}
                >
                  {c.base} <span className="font-normal opacity-80">{p ? fmtUsd(p, priceDigits(p)) : "…"}</span>
                </button>
              );
            })}
          </div>
          <TradingViewChart symbol={selSymbol} />
          <p className="mt-2 text-xs text-zinc-500">
            {selCoin.name} ({selCoin.base}/USDT) · live price {selPrice ? fmtP(selPrice) : "loading…"}
            {selHolding ? ` · you own ${selHolding.qty.toFixed(6)} ${selCoin.base} (avg cost ${fmtUsd(selHolding.avgCost)})` : " · you own none yet"}
            {selFutures.length > 0 ? ` · ${selFutures.length} open paper futures position(s)` : ""}
          </p>
        </div>

        {/* Order form */}
        <div ref={formRef} className="scroll-mt-24 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-white">Place a paper trade</h2>
            <button onClick={reset} className="rounded-lg border border-red-500/40 px-3 py-1.5 text-xs font-bold text-red-300 hover:bg-red-500/10">
              Reset portfolio
            </button>
          </div>
          <p className="mt-1 text-sm text-zinc-400">
            {selCoin.name} ({selCoin.base}/USDT) · live {selPrice ? fmtP(selPrice) : "loading…"}
          </p>

          {/* Spot / Futures switch */}
          <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-zinc-950 p-1">
            <button
              onClick={() => setMode("spot")}
              className={`rounded-lg px-3 py-2 text-sm font-bold transition-all ${mode === "spot" ? "bg-emerald-500 text-zinc-950" : "text-zinc-300 hover:bg-zinc-800"}`}
            >
              Spot — you own it
            </button>
            <button
              onClick={() => setMode("futures")}
              className={`rounded-lg px-3 py-2 text-sm font-bold transition-all ${mode === "futures" ? "bg-amber-400 text-zinc-950" : "text-zinc-300 hover:bg-zinc-800"}`}
            >
              Futures — Long / Short
            </button>
          </div>
          <p className="mt-2 text-xs text-zinc-500">
            {mode === "spot"
              ? "Spot: you buy the coin and hold it. You can only profit when the price goes up."
              : "Futures (paper only): you bet on the direction without owning the coin. Long wins if price rises, Short wins if price falls. Simulated — no funding fees, no real liquidation."}
          </p>

          {/* Side */}
          <div className="mt-4 grid grid-cols-2 gap-2">
            {mode === "spot" ? (
              <>
                <button onClick={() => setSpotSide("BUY")} className={`rounded-xl px-3 py-2.5 text-sm font-bold transition-all ${spotSide === "BUY" ? "bg-emerald-500 text-zinc-950 shadow-md shadow-emerald-500/30" : "border border-zinc-700 text-zinc-300 hover:bg-zinc-800"}`}>Buy — price goes up</button>
                <button onClick={() => setSpotSide("SELL")} className={`rounded-xl px-3 py-2.5 text-sm font-bold transition-all ${spotSide === "SELL" ? "bg-red-500 text-white shadow-md shadow-red-500/30" : "border border-zinc-700 text-zinc-300 hover:bg-zinc-800"}`}>Sell — take profits / exit</button>
              </>
            ) : (
              <>
                <button onClick={() => setFutSide("LONG")} className={`rounded-xl px-3 py-2.5 text-sm font-bold transition-all ${futSide === "LONG" ? "bg-emerald-500 text-zinc-950 shadow-md shadow-emerald-500/30" : "border border-zinc-700 text-zinc-300 hover:bg-zinc-800"}`}>Long — price goes up</button>
                <button onClick={() => setFutSide("SHORT")} className={`rounded-xl px-3 py-2.5 text-sm font-bold transition-all ${futSide === "SHORT" ? "bg-red-500 text-white shadow-md shadow-red-500/30" : "border border-zinc-700 text-zinc-300 hover:bg-zinc-800"}`}>Short — price goes down</button>
              </>
            )}
          </div>

          {/* Leverage (futures only) */}
          {mode === "futures" && (
            <div className="mt-4">
              <p className="text-xs font-bold uppercase tracking-wide text-zinc-500">Leverage</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {LEVELS.map((l) => (
                  <button
                    key={l}
                    onClick={() => setLev(l)}
                    className={`rounded-lg border px-3 py-1.5 text-sm font-bold transition-all ${lev === l ? "border-amber-400 bg-amber-400 text-zinc-950" : "border-zinc-700 text-zinc-300 hover:bg-zinc-800"}`}
                  >
                    {l}x
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-zinc-500">
                {lev === 1
                  ? "1x is the house rule — no leverage in v1. Your $ risk is the same as spot; only the direction is different."
                  : `⚠️ ${lev}x is paper-only, higher risk, and never recommended. It multiplies gains AND losses — a ${lev === 2 ? "50" : lev === 3 ? "33" : lev === 5 ? "20" : "10"}% move against you wipes the margin. Keep it at 1x.`}
              </p>
            </div>
          )}

          {/* Amount */}
          <div className="mt-4">
            <div className="flex items-center justify-between">
              <label htmlFor="paper-amount" className="text-xs font-bold uppercase tracking-wide text-zinc-500">Amount</label>
              <div className="flex gap-1 rounded-lg bg-zinc-950 p-0.5 text-xs font-bold">
                <button onClick={() => setAmtMode("usd")} className={`rounded-md px-2 py-1 ${amtMode === "usd" ? "bg-zinc-700 text-white" : "text-zinc-400"}`}>$ USDT</button>
                <button onClick={() => setAmtMode("qty")} className={`rounded-md px-2 py-1 ${amtMode === "qty" ? "bg-zinc-700 text-white" : "text-zinc-400"}`}>{selCoin.base} qty</button>
              </div>
            </div>
            <input
              id="paper-amount"
              inputMode="decimal"
              placeholder={amtMode === "usd" ? "Amount in USDT (e.g. 500)" : `Amount in ${selCoin.base}`}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white placeholder:text-zinc-500 transition-colors focus:border-emerald-500 focus:outline-none"
            />
            <div className="mt-2 flex gap-2 text-xs">
              {[25, 50, 100].map((pct) => (
                <button
                  key={pct}
                  onClick={() => {
                    setAmtMode("usd");
                    setAmount(String(Math.max(0, Math.floor((maxUsd * pct) / 100))));
                  }}
                  className="rounded-lg border border-zinc-700 px-2.5 py-1 font-bold text-zinc-300 hover:bg-zinc-800"
                >
                  {pct === 100 ? "Max" : `${pct}%`}
                </button>
              ))}
              <span className="self-center text-zinc-500">of what you can afford ({fmtUsd(Math.max(0, maxUsd))})</span>
            </div>
          </div>

          {/* Stop / target */}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="paper-stop" className="text-xs font-bold uppercase tracking-wide text-zinc-500">Stop-loss (optional)</label>
              <input
                id="paper-stop"
                inputMode="decimal"
                placeholder={selPrice ? fmtP(selPrice) : "Price"}
                value={stopIn}
                onChange={(e) => setStopIn(e.target.value)}
                className="mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white placeholder:text-zinc-500 transition-colors focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="paper-target" className="text-xs font-bold uppercase tracking-wide text-zinc-500">Target (optional)</label>
              <input
                id="paper-target"
                inputMode="decimal"
                placeholder={selPrice ? fmtP(selPrice) : "Price"}
                value={targetIn}
                onChange={(e) => setTargetIn(e.target.value)}
                className="mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white placeholder:text-zinc-500 transition-colors focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>
          <p className="mt-1.5 text-xs text-zinc-500">
            Stops and targets are saved on the position and auto-close it live when the price hits them — that is the
            safety net. No stop = your whole position is at risk.
          </p>

          {/* Preview */}
          {notional > 0 && selPrice > 0 && (
            <div className="mt-4 rounded-xl bg-zinc-950 p-3 text-sm">
              <p className="font-bold text-white">Before you confirm</p>
              <dl className="mt-2 space-y-1 text-zinc-300">
                <div className="flex justify-between"><dt>Live price</dt><dd className="font-bold text-white">{fmtP(selPrice)}</dd></div>
                <div className="flex justify-between"><dt>{mode === "spot" && spotSide === "SELL" ? "You sell" : "You get"} ≈</dt><dd className="font-bold text-white">{qtyPreview.toFixed(6)} {selCoin.base}</dd></div>
                <div className="flex justify-between"><dt>Fee (0.1%)</dt><dd>{fmtUsd(feePreview)}</dd></div>
                {mode === "futures" && (
                  <>
                    <div className="flex justify-between"><dt>Margin locked (your money at risk)</dt><dd className="font-bold text-amber-300">{fmtUsd(marginPreview)}</dd></div>
                    <div className="flex justify-between"><dt>Rough liquidation price</dt><dd className="font-bold text-red-300">{fmtP(futuresLiqPrice({ entryPrice: selPrice, leverage: lev, side: futSide } as PaperFuturesPosition))} <span className="font-normal text-zinc-500">(estimate)</span></dd></div>
                  </>
                )}
                {riskUsd !== null && (
                  <div className="flex justify-between">
                    <dt>This is what you&apos;d lose if the stop hits</dt>
                    <dd className={`font-bold ${riskPct !== null && riskPct > 1 ? "text-red-300" : "text-white"}`}>{fmtUsd(riskUsd)} ({riskPct?.toFixed(2)}% of portfolio)</dd>
                  </div>
                )}
                {riskUsd === null && mode !== "spot" && spotSide !== "SELL" && (
                  <div className="flex justify-between"><dt>No stop set</dt><dd className="font-bold text-amber-300">Whole position at risk</dd></div>
                )}
                {mode === "spot" && spotSide === "SELL" && selHolding && (
                  <div className="flex justify-between"><dt>Realised P&L on this sale ≈</dt><dd className={`font-bold ${qtyPreview * (selPrice - selHolding.avgCost) >= 0 ? "text-emerald-300" : "text-red-300"}`}>{fmtUsd(qtyPreview * (selPrice - selHolding.avgCost) - feePreview)}</dd></div>
                )}
              </dl>
              <p className="mt-2 text-xs text-zinc-500">
                House rule: risk 1% of your portfolio per trade ({fmtUsd(onePct)}).{" "}
                {riskPct !== null && riskPct > 1
                  ? `This trade risks ${riskPct.toFixed(2)}% — more than the rule. Consider a smaller size or a tighter stop.`
                  : "This trade is within the rule."}
              </p>
            </div>
          )}
          {previewError && <p className="mt-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-200">{previewError}</p>}

          <button
            onClick={executeOrder}
            disabled={!canTrade}
            className={`mt-4 w-full rounded-xl px-5 py-3 text-sm font-bold shadow-lg transition-all active:scale-[0.98] ${
              !canTrade
                ? "cursor-not-allowed bg-zinc-800 text-zinc-500"
                : mode === "spot"
                  ? spotSide === "BUY"
                    ? "bg-emerald-500 text-zinc-950 shadow-emerald-500/30 hover:bg-emerald-400"
                    : "bg-red-500 text-white shadow-red-500/30 hover:bg-red-400"
                  : futSide === "LONG"
                    ? "bg-emerald-500 text-zinc-950 shadow-emerald-500/30 hover:bg-emerald-400"
                    : "bg-red-500 text-white shadow-red-500/30 hover:bg-red-400"
            }`}
          >
            {mode === "spot"
              ? spotSide === "BUY"
                ? `Buy ${selCoin.base} (paper)`
                : `Sell ${selCoin.base} (paper)`
              : `Open ${futSide} ${lev}x (paper)`}
          </button>
          {mode === "futures" && (
            <p className="mt-2 text-xs leading-relaxed text-zinc-500">
              Paper futures are simulated: no funding fees are charged. Real perpetual futures charge a funding fee
              every 8 hours — longs pay shorts when funding is positive.
            </p>
          )}
        </div>
      </div>

      {/* Open positions */}
      <div className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30">
        <h2 className="font-bold text-white">Your open positions — live P&L</h2>

        {/* Spot holdings */}
        <h3 className="mt-4 text-sm font-bold uppercase tracking-wide text-zinc-400">Spot — what you own</h3>
        {Object.keys(state.holdings).length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">Nothing held yet. Buy a coin above to start.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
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
                  const key = `spot:${sym}`;
                  const edit = posEdits[key] ?? { stop: h.stop ? String(h.stop) : "", target: h.target ? String(h.target) : "" };
                  return (
                    <tr key={sym} className="border-b border-zinc-800/60 align-top">
                      <td className="py-2 font-bold text-white">{sym.replace("USDT", "")}</td>
                      <td className="py-2 text-zinc-300">{h.qty.toFixed(6)}</td>
                      <td className="py-2 text-zinc-300">{fmtUsd(h.avgCost, 2)}</td>
                      <td className="py-2 text-zinc-300">{p ? fmtP(p) : "—"}</td>
                      <td className="py-2 text-white">{fmtUsd(h.qty * p)}</td>
                      <td className={`py-2 font-bold ${pnlH >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                        {pnlH >= 0 ? "+" : ""}{fmtUsd(pnlH)} <span className="font-normal">({fmtPct(pnlPctH)})</span>
                      </td>
                      <td className="py-2">
                        <div className="flex gap-1">
                          <input
                            aria-label={`Stop for ${sym}`}
                            placeholder="Stop"
                            inputMode="decimal"
                            value={edit.stop}
                            onChange={(e) => setPosEdits({ ...posEdits, [key]: { ...edit, stop: e.target.value } })}
                            className="w-20 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                          />
                          <input
                            aria-label={`Target for ${sym}`}
                            placeholder="Target"
                            inputMode="decimal"
                            value={edit.target}
                            onChange={(e) => setPosEdits({ ...posEdits, [key]: { ...edit, target: e.target.value } })}
                            className="w-20 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                          />
                          <button onClick={() => saveLevels("spot", key, sym)} className="rounded-md border border-zinc-700 px-2 py-1 text-xs font-bold text-zinc-200 hover:bg-zinc-800">Save</button>
                        </div>
                        <p className="mt-1 text-[11px] text-zinc-500">
                          {h.stop ? `Stop ${fmtP(h.stop)} · ` : "No stop · "}{h.target ? `Target ${fmtP(h.target)}` : "No target"}
                        </p>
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

        {/* Futures positions */}
        <h3 className="mt-6 text-sm font-bold uppercase tracking-wide text-zinc-400">Futures (paper) — Long / Short</h3>
        {state.futures.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">
            No open futures positions. Switch the order form to Futures to open a paper long or short — 1x by default,
            never recommended above that.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400">
                  <th className="py-2">Coin / Side</th>
                  <th className="py-2">Entry</th>
                  <th className="py-2">Live price</th>
                  <th className="py-2">Size</th>
                  <th className="py-2">Margin</th>
                  <th className="py-2">Liq. price*</th>
                  <th className="py-2">You&apos;re up / down</th>
                  <th className="py-2">Stop / Target</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {state.futures.map((pos) => {
                  const p = prices[pos.symbol] ?? pos.entryPrice;
                  const pnlF = futuresPnl(pos, p);
                  const pnlPctF = pos.margin > 0 ? (pnlF / pos.margin) * 100 : 0;
                  const key = `fut:${pos.id}`;
                  const edit = posEdits[key] ?? { stop: pos.stop ? String(pos.stop) : "", target: pos.target ? String(pos.target) : "" };
                  return (
                    <tr key={pos.id} className="border-b border-zinc-800/60 align-top">
                      <td className="py-2 font-bold text-white">
                        {pos.symbol.replace("USDT", "")}{" "}
                        <span className={pos.side === "LONG" ? "text-emerald-400" : "text-red-400"}>{pos.side} {pos.leverage}x</span>
                      </td>
                      <td className="py-2 text-zinc-300">{fmtP(pos.entryPrice)}</td>
                      <td className="py-2 text-zinc-300">{fmtP(p)}</td>
                      <td className="py-2 text-zinc-300">{pos.qty.toFixed(6)} <span className="text-zinc-500">({fmtUsd(pos.qty * pos.entryPrice)})</span></td>
                      <td className="py-2 text-white">{fmtUsd(pos.margin)}</td>
                      <td className="py-2 font-bold text-red-300">{fmtP(futuresLiqPrice(pos))}</td>
                      <td className={`py-2 font-bold ${pnlF >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                        {pnlF >= 0 ? "+" : ""}{fmtUsd(pnlF)} <span className="font-normal">({fmtPct(pnlPctF)} of margin)</span>
                      </td>
                      <td className="py-2">
                        <div className="flex gap-1">
                          <input
                            aria-label={`Stop for ${pos.symbol} ${pos.side}`}
                            placeholder="Stop"
                            inputMode="decimal"
                            value={edit.stop}
                            onChange={(e) => setPosEdits({ ...posEdits, [key]: { ...edit, stop: e.target.value } })}
                            className="w-20 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                          />
                          <input
                            aria-label={`Target for ${pos.symbol} ${pos.side}`}
                            placeholder="Target"
                            inputMode="decimal"
                            value={edit.target}
                            onChange={(e) => setPosEdits({ ...posEdits, [key]: { ...edit, target: e.target.value } })}
                            className="w-20 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                          />
                          <button onClick={() => saveLevels("fut", key, pos.symbol, pos.id)} className="rounded-md border border-zinc-700 px-2 py-1 text-xs font-bold text-zinc-200 hover:bg-zinc-800">Save</button>
                        </div>
                        <p className="mt-1 text-[11px] text-zinc-500">
                          {pos.stop ? `Stop ${fmtP(pos.stop)} · ` : "No stop · "}{pos.target ? `Target ${fmtP(pos.target)}` : "No target"}
                        </p>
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
          </div>
        )}
        <p className="mt-2 text-xs text-zinc-500">
          * Liquidation price is a rough estimate (isolated margin, maintenance margin ignored — a real exchange
          liquidates earlier). Paper futures never actually liquidate here; the price is shown so you learn what it
          means. Funding fees are not charged in this simulation.
        </p>
      </div>

      {/* Suggestions — "Invest here" */}
      <div className="mt-6 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-5 shadow-md shadow-black/30">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-white">Invest here — ideas to paper-trade</h2>
          <button onClick={loadSuggestions} className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-zinc-800">
            Refresh ideas
          </button>
        </div>
        <p className="mt-1 text-sm text-zinc-400">
          Top ideas right now, from the analyser score and Signals (4H). Paper only, untested, not financial
          advice. A top pick is the strongest signal right now, not a guarantee. One click pre-fills the order
          form — you still check the numbers and confirm. Long ideas pre-fill a spot buy; Short ideas pre-fill
          a 1x paper futures short (spot can&apos;t short).
        </p>
        <p className="mt-2 text-xs font-bold text-amber-300">
          PAPER ONLY · UNTESTED · Not financial advice — never a guarantee. These ideas have not been backtested.
        </p>
        {sugLoading && <p className="mt-4 text-sm text-zinc-400">Scanning all 10 coins for setups…</p>}
        {sugError && <p className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">{sugError}</p>}
        {!sugLoading && !sugError && topSuggestions.length === 0 && (
          <p className="mt-4 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 text-sm text-zinc-400">
            No tradeable ideas right now — no setup scored high enough. That is normal; waiting is a position. Check
            the watchlist ideas below, or open the <Link href="/signals" className="text-emerald-400 underline">Signals page</Link> for the full list.
          </p>
        )}
        {!sugLoading && topSuggestions.length > 0 && (
          <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {topSuggestions.map((s) => {
              const live = prices[s.symbol] ?? s.priceAtPublish;
              return (
                <div key={s.id} className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 shadow-md shadow-black/30">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-white">{s.base} <span className="font-normal text-zinc-500">/ USDT · {s.timeframe}</span></p>
                    <span className={directionPill(s.direction)}>{s.direction}</span>
                  </div>
                  <p className="mt-1 text-sm text-zinc-400">{STRATEGY_LABELS[s.strategy]}</p>
                  <div className="mt-2 flex items-end justify-between">
                    <p className="text-2xl font-black text-emerald-300">{s.score}<span className="text-sm font-normal text-zinc-500">/100</span></p>
                    <p className="text-xs text-zinc-500">Live {fmtP(live)}</p>
                  </div>
                  <dl className="mt-2 space-y-1 text-xs text-zinc-300">
                    <div className="flex justify-between"><dt className="text-zinc-500">Entry zone</dt><dd className="font-bold text-white">{fmtP(s.entryLow)} – {fmtP(s.entryHigh)}</dd></div>
                    <div className="flex justify-between"><dt className="text-zinc-500">Stop — if this hits, you&apos;re out</dt><dd className="font-bold text-red-300">{fmtP(s.stop)}</dd></div>
                    <div className="flex justify-between"><dt className="text-zinc-500">Target 1 / Target 2</dt><dd className="font-bold text-emerald-300">{fmtP(s.target1)} ({s.target1R}R) / {fmtP(s.target2)} ({s.target2R}R)</dd></div>
                    <div className="flex justify-between"><dt className="text-zinc-500">Suggested size (1% risk)</dt><dd className="font-bold text-white">{fmtUsd(s.positionSizeUsd)}</dd></div>
                  </dl>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-400">{s.reasoning[0]}</p>
                  <button
                    onClick={() => prefillFromSignal(s)}
                    className="mt-3 w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-zinc-950 shadow-md shadow-emerald-500/25 transition-all hover:bg-emerald-400 active:scale-[0.98]"
                  >
                    Paper trade this →
                  </button>
                  <p className="mt-1.5 text-center text-[11px] text-zinc-500">
                    {s.direction === "Long" ? "Pre-fills a spot buy." : "Pre-fills a 1x paper futures short."} You confirm it — nothing is bought automatically.
                  </p>
                </div>
              );
            })}
          </div>
        )}
        {!sugLoading && otherSuggestions.length > 0 && (
          <div className="mt-5">
            <h3 className="text-sm font-bold uppercase tracking-wide text-zinc-400">More ideas — Short, Range &amp; Watch go to your paper watchlist</h3>
            <div className="mt-2 space-y-2">
              {otherSuggestions.slice(0, 5).map((s) => (
                <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 text-sm">
                  <p className="text-zinc-200">
                    <b className="text-white">{s.base}</b> · {STRATEGY_LABELS[s.strategy]} · score {s.score}/100 ·{" "}
                    <span className="text-zinc-500">{s.direction === "Watch" ? "No setup yet — waiting for a trigger." : s.reasoning[0]}</span>
                  </p>
                  <div className="flex items-center gap-2">
                    <span className={directionPill(s.direction)}>{s.direction}</span>
                    {s.direction === "Short" ? (
                      <button onClick={() => prefillFromSignal(s)} className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400">
                        Paper short it (1x) →
                      </button>
                    ) : isSymbolWatched(watchlist, s.symbol) ? (
                      <button onClick={() => removeWatchlistBySymbol(s.symbol)} className="rounded-lg border border-emerald-500/50 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20">
                        ✓ Watching — tap to remove
                      </button>
                    ) : (
                      <button onClick={() => addToWatchlist(s)} className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-zinc-800">
                        Add to watchlist
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        <p className="mt-3 text-xs text-zinc-500">
          {sugGeneratedAt ? `Ideas generated ${sugGeneratedAt.toLocaleTimeString()} · ` : ""}Levels are computed from live
          price, ATR and swing levels — never invented. Full reasoning, scenario tree and kill-switch checks live on the{" "}
          <Link href="/signals" className="text-emerald-400 underline">Signals page</Link>.
        </p>
      </div>

      {/* Paper watchlist — always visible, so adding has immediate visible feedback */}
      <div ref={watchlistRef} className="mt-6 scroll-mt-24 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30">
        <h2 className="font-bold text-white">Your watchlist <span className="text-sm font-normal text-zinc-500">— Short / Range / Watch ideas you saved, with live status</span></h2>
        {watchlist.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">
            Nothing watched yet — tap “Add to watchlist” on an idea above and it will appear here with its live price
            and score. The list is saved in this browser, so it survives a reload.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {watchlist.map((w) => {
              const livePrice = ticks[w.symbol]?.price ?? w.priceAtPublish;
              const liveScore = scoreBySymbol[w.symbol];
              const st = evaluateStatus(
                { direction: w.direction, stop: w.stop, target1: w.target1, target2: w.target2, invalidation: w.stop },
                livePrice,
              );
              return (
                <div key={w.id} className="rounded-xl border border-zinc-800 bg-zinc-950 p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-white">{w.base} · {w.direction} · {STRATEGY_LABELS[w.strategy]} · {w.timeframe}</p>
                    <div className="flex items-center gap-2">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${st.status === "Stopped out" ? "bg-red-500/15 text-red-300" : st.status === "Target hit" ? "bg-emerald-500/15 text-emerald-300" : st.status === "Invalidated" ? "bg-amber-500/15 text-amber-300" : "bg-zinc-500/15 text-zinc-300"}`}>{st.status}</span>
                      <button onClick={() => removeWatchlist(w.id)} className="rounded-lg border border-zinc-700 px-2 py-1 text-xs font-bold text-zinc-300 hover:bg-zinc-800">Remove</button>
                    </div>
                  </div>
                  <p className="mt-1 text-zinc-400">
                    Entry {w.entryMid > 0 ? `${fmtP(w.entryLow)} – ${fmtP(w.entryHigh)}` : "—"} · Stop {fmtP(w.stop)} · TP1 {w.target1 > 0 ? fmtP(w.target1) : "—"} · TP2 {w.target2 > 0 ? fmtP(w.target2) : "—"} · Live {fmtP(livePrice)}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">
                    Added {new Date(w.addedAt).toLocaleString()} · score at publish {w.scoreAtPublish}/100
                    {liveScore !== undefined ? ` · score now ${liveScore}/100` : ""} · {w.note}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Copy signals feed */}
      {follows.length > 0 && (
        <div className="mt-6 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-5">
          <h2 className="font-bold text-white">Copy-trading activity</h2>
          <p className="mt-1 text-sm text-zinc-400">
            You are following {follows.length} leader(s). Trades copied from a leader appear in your trade history
            below with that leader as the source. Copy trading copies risk too.
          </p>
          <ul className="mt-3 space-y-1 text-sm text-zinc-300">
            {follows.map((f) => (
              <li key={f.leaderId}>
                • {f.leaderId} — allocation {fmtUsd(f.allocation)} virtual · followed{" "}
                {new Date(f.followedAt).toLocaleDateString()}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* History */}
      <div className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30">
        <h2 className="font-bold text-white">Trade history</h2>
        {state.trades.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">No trades yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400">
                  <th className="py-2">Time</th>
                  <th className="py-2">Coin</th>
                  <th className="py-2">Side</th>
                  <th className="py-2">Type</th>
                  <th className="py-2">Qty</th>
                  <th className="py-2">Price</th>
                  <th className="py-2">Fee</th>
                  <th className="py-2">Source</th>
                </tr>
              </thead>
              <tbody>
                {state.trades.slice(0, 50).map((t) => (
                  <tr key={t.id} className="border-b border-zinc-800/60">
                    <td className="py-2 text-zinc-400">{new Date(t.time).toLocaleString()}</td>
                    <td className="py-2 font-bold text-white">{t.symbol.replace("USDT", "")}</td>
                    <td className={`py-2 font-bold ${t.side === "BUY" || t.side === "LONG" ? "text-emerald-400" : "text-red-400"}`}>{t.side}</td>
                    <td className="py-2 text-zinc-300">
                      {t.kind === "futures" ? `Futures${t.leverage ? ` ${t.leverage}x` : ""}` : "Spot"}
                    </td>
                    <td className="py-2 text-zinc-300">{t.qty.toFixed(6)}</td>
                    <td className="py-2 text-zinc-300">{fmtUsd(t.price, 2)}</td>
                    <td className="py-2 text-zinc-300">{fmtUsd(t.fee)}</td>
                    <td className="py-2 text-zinc-400">{t.source === "manual" ? "Manual" : t.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-4 text-xs text-zinc-500">
          Saved in this browser only (localStorage). <Link href="/strategies" className="text-emerald-400">What is paper trading? →</Link>
        </p>
      </div>
      <div className="h-8" />
    </div>
  );
}

export default function PaperPage() {
  return (
    <RequireAuth>
      <PaperPageInner />
    </RequireAuth>
  );
}
