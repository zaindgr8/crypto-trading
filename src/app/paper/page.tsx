"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import RequireAuth from "@/components/RequireAuth";
import TradingViewChart from "@/components/TradingViewChart";
import Link from "next/link";
import { IconAlert, IconCheck, IconEye, IconInfo, IconRefresh } from "@/components/icons";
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
    Long: "text-up",
    Short: "text-down",
    Range: "text-warn",
    Watch: "text-ink3",
  };
  return `font-mono text-xs font-medium tabular-nums ${map[d] ?? "text-ink3"}`;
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
        if (m) { msgs.push(`Stop hit on ${sym.replace("USDT", "")} — ${m}`); changed = true; }
      } else if (h.target && price >= h.target) {
        const m = spotSellDraft(next, sym, h.qty, price, "target");
        if (m) { msgs.push(`Target hit on ${sym.replace("USDT", "")} — ${m}`); changed = true; }
      }
    }
    for (const pos of cur.futures) {
      const price = p[pos.symbol];
      if (!price) continue;
      const stopHit = pos.stop !== null && ((pos.side === "LONG" && price <= pos.stop) || (pos.side === "SHORT" && price >= pos.stop));
      const targetHit = pos.target !== null && ((pos.side === "LONG" && price >= pos.target) || (pos.side === "SHORT" && price <= pos.target));
      if (stopHit) {
        const m = futuresCloseDraft(next, pos, price, "stop");
        if (m) { msgs.push(`Stop hit — ${m}`); changed = true; }
      } else if (targetHit) {
        const m = futuresCloseDraft(next, pos, price, "target");
        if (m) { msgs.push(`Target hit — ${m}`); changed = true; }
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
  // Fixed: one entry per coin, the button flips to "Watching", the section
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
  const alloc: { label: string; value: number; color: string }[] = [{ label: "Cash (free to trade)", value: state.cash, color: "bg-ink/20" }];
  for (const [sym, h] of Object.entries(state.holdings)) {
    alloc.push({ label: `${sym.replace("USDT", "")} — you own`, value: h.qty * (prices[sym] ?? 0), color: "bg-ink/20" });
  }
  for (const p of state.futures) {
    alloc.push({ label: `${p.symbol.replace("USDT", "")} ${p.side} ${p.leverage}x (margin + P&L)`, value: Math.max(0, p.margin + futuresPnl(p, prices[p.symbol] ?? p.entryPrice)), color: "bg-ink/20" });
  }
  const allocTotal = alloc.reduce((a, x) => a + x.value, 0);

  return (
    <div className="container-app py-8">
      <h1 className="page-title">Paper Trading</h1>
      <p className="mt-2 text-sm">
        <Link href="/dashboard" className="font-medium text-accent-ink hover:underline">View live dashboard →</Link>
        <span className="text-ink3"> — track your portfolio, leaders and every strategy in real time.</span>
      </p>
      <p className="mt-1 text-ink2">
        Virtual $10,000 USDT, real live prices. Spot and paper futures, with stops, targets and live P&L. No real
        money, no live trading. Prove a strategy for 30+ days before risking a dollar. Paper fee: 0.1% per trade.
      </p>

      <p className="live-line mt-3">
        <span className={liveStatus === "LIVE" ? "live-dot" : liveStatus === "RECONNECTING" ? "live-dot-warn" : "live-dot-down"} />
        {liveStatus === "LIVE" ? "Live — prices streaming, portfolio re-values live" : liveStatus === "RECONNECTING" ? "Reconnecting — polling every 8s" : "Offline"}
      </p>

      {/* Results — dashboard-style strip, first thing under the header */}
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
        {[
          { label: "Portfolio value (live)", value: fmtUsd(value), sub: "Cash + what you own + futures margin & P&L", tone: "text-ink" },
          { label: "Cash — free to trade", value: fmtUsd(state.cash), sub: "Margin for futures is already set aside", tone: "text-ink" },
          { label: "Invested", value: fmtUsd(invested), sub: `Spot ${fmtUsd(spotValue)} · Futures margin ${fmtUsd(marginUsed)}`, tone: "text-ink" },
          { label: "Total P&L", value: `${pnl >= 0 ? "+" : ""}${fmtUsd(pnl)} (${fmtPct(pnlPct)})`, sub: `Realised ${fmtUsd(state.realisedPnl)} · started at ${fmtUsd(STARTING_CASH)}`, tone: pnl >= 0 ? "text-up" : "text-down" },
          { label: "Today's P&L", value: `${todayPnl >= 0 ? "+" : ""}${fmtUsd(todayPnl)}`, sub: "Since midnight, live — resets daily", tone: todayPnl >= 0 ? "text-up" : "text-down" },
          { label: "Open positions", value: String(openPositions), sub: `${Object.keys(state.holdings).length} spot · ${state.futures.length} futures`, tone: "text-ink" },
          { label: "Unrealised P&L", value: `${unreal >= 0 ? "+" : ""}${fmtUsd(unreal)} (${fmtPct(unrealPct)})`, sub: "Open positions only — changes every second with price", tone: unreal >= 0 ? "text-up" : "text-down" },
          { label: "Margin used (futures)", value: fmtUsd(marginUsed), sub: state.futures.length === 0 ? "No open futures positions" : `${state.futures.length} open futures position(s)`, tone: "text-ink" },
        ].map((s) => (
          <div key={s.label} className="card p-4">
            <p className="stat-label">{s.label}</p>
            <p className={`stat-value ${s.tone}`}>{s.value}</p>
            <p className="stat-sub">{s.sub}</p>
          </div>
        ))}
      </div>

      {msg && (<div className="card-compact mt-4 flex items-start gap-2 text-sm text-ink2"><IconInfo className="mt-0.5" /><p>{msg}</p></div>)}

      {/* Honesty banner */}
      <div className="honesty mt-4">
        <p><strong>Paper / educational only — not financial advice.</strong> No real money, no API keys, no backend.</p>
        <p className="mt-1">
          Everything here is simulated and saved in this browser only. Suggestions are <strong>untested</strong> — never a
          guarantee. Futures here are paper-only: no funding fees are charged, and the liquidation price is a rough
          estimate. Leverage is never recommended.
        </p>
      </div>

      {/* How paper trading works — collapsible, now below the results */}
      <details open className="card mt-6">
        <summary className="cursor-pointer font-medium text-ink">
          How paper trading works <span className="meta">(tap to hide / show)</span>
        </summary>
        <ol className="mt-3 grid gap-3 text-sm text-ink2 sm:grid-cols-2 lg:grid-cols-4">
          <li className="rounded-xl border border-line bg-deep p-3"><span className="font-medium text-accent-ink">1. Pick a coin</span> — the chart and order form follow it. Prices are live from Binance.</li>
          <li className="rounded-xl border border-line bg-deep p-3"><span className="font-medium text-accent-ink">2. Place a paper trade</span> — Spot if you want to own the coin, Futures (paper) to long or short it. Set a stop and a target.</li>
          <li className="rounded-xl border border-line bg-deep p-3"><span className="font-medium text-accent-ink">3. Watch it live</span> — your value, P&L and equity curve update as prices move. Stops and targets auto-close the position.</li>
          <li className="rounded-xl border border-line bg-deep p-3"><span className="font-medium text-accent-ink">4. Learn, don&apos;t chase</span> — a stop is your safety net. If the stop hits, you lose only what the preview said — nothing more.</li>
        </ol>
      </details>

      {/* Equity curve + allocation */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="card">
          <h2 className="section-title">Your money over time</h2>
          {hist.length < 2 ? (
            <p className="mt-2 text-sm text-ink3">No trades yet — your chart grows as you trade. Starting value $10,000.</p>
          ) : (
            <>
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="mt-3 h-36 w-full">
                <polygon points={areaPoints} fill="#10b981" fillOpacity="0.08" />
                <polyline points={linePoints} fill="none" stroke="#10b981" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
              </svg>
              <p className="meta mt-1 flex justify-between">
                <span>Start {fmtUsd(hist[0]?.value ?? STARTING_CASH)}</span>
                <span>Now {fmtUsd(value)}</span>
              </p>
            </>
          )}
          <p className="meta mt-1">
            Range {fmtUsd(minV)} – {fmtUsd(maxV)} · {hist.length} recorded point(s) · a new point is saved every 30s while you hold, and on every trade.
          </p>
        </div>
        <div className="card">
          <h2 className="section-title">Where your money is</h2>
          {allocTotal <= 0 ? (
            <p className="mt-2 text-sm text-ink3">All cash — buy something above to see your allocation.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {alloc.map((a) => {
                const pct = allocTotal > 0 ? (a.value / allocTotal) * 100 : 0;
                return (
                  <li key={a.label}>
                    <div className="flex justify-between text-sm">
                      <span className="text-ink2">{a.label}</span>
                      <span className="figure">{fmtUsd(a.value)} <span className="meta">({pct.toFixed(1)}%)</span></span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded bg-raised">
                      <div className={`h-full rounded ${a.color}`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="meta mt-3">Bars are shares of your live portfolio value ({fmtUsd(value)}). Futures show margin + live P&L, not the full notional.</p>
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
                  className={`shrink-0 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors duration-150 ${
                    selSymbol === c.symbol
                      ? "border-line bg-raised text-ink ring-1 ring-line"
                      : "border-line bg-card text-ink2 hover:bg-raised hover:text-ink"
                  }`}
                >
                  {c.base} <span className="font-mono tabular-nums text-ink3">{p ? fmtUsd(p, priceDigits(p)) : "…"}</span>
                </button>
              );
            })}
          </div>
          <TradingViewChart symbol={selSymbol} />
          <p className="meta mt-2">
            {selCoin.name} ({selCoin.base}/USDT) · live price {selPrice ? fmtP(selPrice) : "loading…"}
            {selHolding ? ` · you own ${selHolding.qty.toFixed(6)} ${selCoin.base} (avg cost ${fmtUsd(selHolding.avgCost)})` : " · you own none yet"}
            {selFutures.length > 0 ? ` · ${selFutures.length} open paper futures position(s)` : ""}
          </p>
        </div>

        {/* Order form */}
        <div ref={formRef} className="card scroll-mt-24 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="section-title">Place a paper trade</h2>
            <button onClick={reset} className="btn-danger h-8 px-3 text-xs">
              Reset portfolio
            </button>
          </div>
          <p className="mt-1 text-sm text-ink2">
            {selCoin.name} ({selCoin.base}/USDT) · live {selPrice ? fmtP(selPrice) : "loading…"}
          </p>

          {/* Spot / Futures switch */}
          <div className="segmented mt-4">
            <button
              onClick={() => setMode("spot")}
              className={mode === "spot" ? "segmented-btn-active flex-1" : "segmented-btn flex-1"}
            >
              Spot
            </button>
            <button
              onClick={() => setMode("futures")}
              className={mode === "futures" ? "segmented-btn-active flex-1" : "segmented-btn flex-1"}
            >
              Futures
            </button>
          </div>
          <p className="mt-2 text-xs text-ink3">
            {mode === "spot"
              ? "Spot: you buy the coin and hold it. You can only profit when the price goes up."
              : "Futures (paper only): you bet on the direction without owning the coin. Long wins if price rises, Short wins if price falls. Simulated — no funding fees, no real liquidation."}
          </p>

          {/* Side */}
          <div className="mt-4 grid grid-cols-2 gap-2">
            {mode === "spot" ? (
              <>
                <button onClick={() => setSpotSide("BUY")} className={`rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150 ${spotSide === "BUY" ? "bg-accent text-zinc-950" : "border border-line bg-card text-ink2 hover:bg-raised hover:text-ink"}`}>Buy</button>
                <button onClick={() => setSpotSide("SELL")} className={`rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150 ${spotSide === "SELL" ? "bg-down text-white" : "border border-line bg-card text-ink2 hover:bg-raised hover:text-ink"}`}>Sell</button>
              </>
            ) : (
              <>
                <button onClick={() => setFutSide("LONG")} className={`rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150 ${futSide === "LONG" ? "bg-accent text-zinc-950" : "border border-line bg-card text-ink2 hover:bg-raised hover:text-ink"}`}>Long</button>
                <button onClick={() => setFutSide("SHORT")} className={`rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150 ${futSide === "SHORT" ? "bg-down text-white" : "border border-line bg-card text-ink2 hover:bg-raised hover:text-ink"}`}>Short</button>
              </>
            )}
          </div>
          <p className="mt-2 text-xs text-ink3">
            {mode === "spot" ? "Buy — price goes up. Sell — take profits or exit." : "Long — price goes up. Short — price goes down."}
          </p>

          {/* Leverage (futures only) */}
          {mode === "futures" && (
            <div className="mt-4">
              <p className="field-label">Leverage</p>
              <div className="segmented mt-2 w-fit flex-wrap">
                {LEVELS.map((l) => (
                  <button
                    key={l}
                    onClick={() => setLev(l)}
                    className={lev === l ? "segmented-btn-active" : "segmented-btn"}
                  >
                    {l}x
                  </button>
                ))}
              </div>
              <p className="mt-2 flex items-start gap-2 text-xs leading-relaxed text-ink3">
                {lev !== 1 && <IconAlert className="mt-0.5 shrink-0 text-warn" />}
                {lev === 1
                  ? "1x is the house rule — no leverage in v1. Your $ risk is the same as spot; only the direction is different."
                  : `${lev}x is paper-only, higher risk, and never recommended. It multiplies gains AND losses — a ${lev === 2 ? "50" : lev === 3 ? "33" : lev === 5 ? "20" : "10"}% move against you wipes the margin. Keep it at 1x.`}
              </p>
            </div>
          )}

          {/* Amount */}
          <div className="mt-4">
            <div className="flex items-center justify-between">
              <label htmlFor="paper-amount" className="field-label">Amount</label>
              <div className="segmented">
                <button onClick={() => setAmtMode("usd")} className={amtMode === "usd" ? "segmented-btn-active" : "segmented-btn"}>$ USDT</button>
                <button onClick={() => setAmtMode("qty")} className={amtMode === "qty" ? "segmented-btn-active" : "segmented-btn"}>{selCoin.base} qty</button>
              </div>
            </div>
            <input
              id="paper-amount"
              inputMode="decimal"
              placeholder={amtMode === "usd" ? "Amount in USDT (e.g. 500)" : `Amount in ${selCoin.base}`}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="input mt-2 font-mono tabular-nums"
            />
            <div className="segmented mt-2 w-fit">
              {[25, 50, 100].map((pct) => (
                <button
                  key={pct}
                  onClick={() => {
                    setAmtMode("usd");
                    setAmount(String(Math.max(0, Math.floor((maxUsd * pct) / 100))));
                  }}
                  className="segmented-btn"
                >
                  {pct === 100 ? "Max" : `${pct}%`}
                </button>
              ))}
            </div>
            <p className="meta mt-2">Of what you can afford ({fmtUsd(Math.max(0, maxUsd))})</p>
          </div>

          {/* Stop / target */}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="paper-stop" className="field-label">Stop-loss (optional)</label>
              <input
                id="paper-stop"
                inputMode="decimal"
                placeholder={selPrice ? fmtP(selPrice) : "Price"}
                value={stopIn}
                onChange={(e) => setStopIn(e.target.value)}
                className="input mt-2 font-mono tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="paper-target" className="field-label">Target (optional)</label>
              <input
                id="paper-target"
                inputMode="decimal"
                placeholder={selPrice ? fmtP(selPrice) : "Price"}
                value={targetIn}
                onChange={(e) => setTargetIn(e.target.value)}
                className="input mt-2 font-mono tabular-nums"
              />
            </div>
          </div>
          <p className="mt-1.5 text-xs text-ink3">
            Stops and targets are saved on the position and auto-close it live when the price hits them — that is the
            safety net. No stop = your whole position is at risk.
          </p>

          {/* Preview */}
          {notional > 0 && selPrice > 0 && (
            <div className="mt-4 rounded-xl border border-line bg-deep p-3 text-sm">
              <p className="font-medium text-ink">Before you confirm</p>
              <dl className="mt-2 space-y-1 text-ink2">
                <div className="flex justify-between"><dt>Live price</dt><dd className="figure">{fmtP(selPrice)}</dd></div>
                <div className="flex justify-between"><dt>{mode === "spot" && spotSide === "SELL" ? "You sell" : "You get"} ≈</dt><dd className="figure">{qtyPreview.toFixed(6)} {selCoin.base}</dd></div>
                <div className="flex justify-between"><dt>Fee (0.1%)</dt><dd className="figure">{fmtUsd(feePreview)}</dd></div>
                {mode === "futures" && (
                  <>
                    <div className="flex justify-between"><dt>Margin locked (your money at risk)</dt><dd className="figure text-warn">{fmtUsd(marginPreview)}</dd></div>
                    <div className="flex justify-between"><dt>Rough liquidation price</dt><dd className="figure text-down">{fmtP(futuresLiqPrice({ entryPrice: selPrice, leverage: lev, side: futSide } as PaperFuturesPosition))} <span className="meta">(estimate)</span></dd></div>
                  </>
                )}
                {riskUsd !== null && (
                  <div className="flex justify-between">
                    <dt>This is what you&apos;d lose if the stop hits</dt>
                    <dd className={`figure ${riskPct !== null && riskPct > 1 ? "text-down" : ""}`}>{fmtUsd(riskUsd)} ({riskPct?.toFixed(2)}% of portfolio)</dd>
                  </div>
                )}
                {riskUsd === null && mode !== "spot" && spotSide !== "SELL" && (
                  <div className="flex justify-between"><dt>No stop set</dt><dd className="figure text-warn">Whole position at risk</dd></div>
                )}
                {mode === "spot" && spotSide === "SELL" && selHolding && (
                  <div className="flex justify-between"><dt>Realised P&L on this sale ≈</dt><dd className={`figure ${qtyPreview * (selPrice - selHolding.avgCost) >= 0 ? "text-up" : "text-down"}`}>{fmtUsd(qtyPreview * (selPrice - selHolding.avgCost) - feePreview)}</dd></div>
                )}
              </dl>
              <p className="mt-2 text-xs text-ink3">
                House rule: risk 1% of your portfolio per trade ({fmtUsd(onePct)}).{" "}
                {riskPct !== null && riskPct > 1
                  ? `This trade risks ${riskPct.toFixed(2)}% — more than the rule. Consider a smaller size or a tighter stop.`
                  : "This trade is within the rule."}
              </p>
            </div>
          )}
          {previewError && (<p className="mt-3 flex items-start gap-2 rounded-xl border border-line bg-card p-3 text-xs text-ink2"><IconAlert className="mt-0.5 shrink-0 text-warn" /><span>{previewError}</span></p>)}

          <button
            onClick={executeOrder}
            disabled={!canTrade}
            className={`mt-4 w-full ${
              !canTrade
                ? "btn cursor-not-allowed bg-raised text-ink3"
                : mode === "spot"
                  ? spotSide === "BUY"
                    ? "btn-primary w-full"
                    : "btn-danger w-full"
                  : futSide === "LONG"
                    ? "btn-primary w-full"
                    : "btn-danger w-full"
            }`}
          >
            {mode === "spot"
              ? spotSide === "BUY"
                ? `Buy ${selCoin.base} (paper)`
                : `Sell ${selCoin.base} (paper)`
              : `Open ${futSide} ${lev}x (paper)`}
          </button>
          {mode === "futures" && (
            <p className="mt-2 text-xs leading-relaxed text-ink3">
              Paper futures are simulated: no funding fees are charged. Real perpetual futures charge a funding fee
              every 8 hours — longs pay shorts when funding is positive.
            </p>
          )}
        </div>
      </div>

      {/* Open positions */}
      <div className="card mt-6">
        <h2 className="section-title">Your open positions — live P&L</h2>

        {/* Spot holdings */}
        <h3 className="section-label mt-4">Spot — what you own</h3>
        {Object.keys(state.holdings).length === 0 ? (
          <p className="mt-2 text-sm text-ink3">Nothing held yet. Buy a coin above to start.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="table-head">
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
                    <tr key={sym} className="table-row">
                      <td className="py-2 font-medium text-ink">{sym.replace("USDT", "")}</td>
                      <td className="py-2 font-mono tabular-nums text-ink2">{h.qty.toFixed(6)}</td>
                      <td className="py-2 font-mono tabular-nums text-ink2">{fmtUsd(h.avgCost, 2)}</td>
                      <td className="py-2 font-mono tabular-nums text-ink2">{p ? fmtP(p) : "—"}</td>
                      <td className="py-2 figure">{fmtUsd(h.qty * p)}</td>
                      <td className={`py-2 font-mono font-medium tabular-nums ${pnlH >= 0 ? "text-up" : "text-down"}`}>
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
                            className="input h-8 w-20 px-2 py-1 text-xs font-mono tabular-nums"
                          />
                          <input
                            aria-label={`Target for ${sym}`}
                            placeholder="Target"
                            inputMode="decimal"
                            value={edit.target}
                            onChange={(e) => setPosEdits({ ...posEdits, [key]: { ...edit, target: e.target.value } })}
                            className="input h-8 w-20 px-2 py-1 text-xs font-mono tabular-nums"
                          />
                          <button onClick={() => saveLevels("spot", key, sym)} className="btn-secondary h-8 px-2 text-xs">Save</button>
                        </div>
                        <p className="meta mt-1">
                          {h.stop ? `Stop ${fmtP(h.stop)} · ` : "No stop · "}{h.target ? `Target ${fmtP(h.target)}` : "No target"}
                        </p>
                      </td>
                      <td className="py-2 text-right">
                        <button onClick={() => closeSpot(sym)} className="btn-danger h-8 px-3 text-xs">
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
        <h3 className="section-label mt-6">Futures (paper) — long / short</h3>
        {state.futures.length === 0 ? (
          <p className="mt-2 text-sm text-ink3">
            No open futures positions. Switch the order form to Futures to open a paper long or short — 1x by default,
            never recommended above that.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="table-head">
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
                    <tr key={pos.id} className="table-row">
                      <td className="py-2 font-medium text-ink">
                        {pos.symbol.replace("USDT", "")}{" "}
                        <span className={pos.side === "LONG" ? "text-up" : "text-down"}>{pos.side} {pos.leverage}x</span>
                      </td>
                      <td className="py-2 font-mono tabular-nums text-ink2">{fmtP(pos.entryPrice)}</td>
                      <td className="py-2 font-mono tabular-nums text-ink2">{fmtP(p)}</td>
                      <td className="py-2 font-mono tabular-nums text-ink2">{pos.qty.toFixed(6)} <span className="text-ink3">({fmtUsd(pos.qty * pos.entryPrice)})</span></td>
                      <td className="py-2 figure">{fmtUsd(pos.margin)}</td>
                      <td className="py-2 font-mono font-medium tabular-nums text-down">{fmtP(futuresLiqPrice(pos))}</td>
                      <td className={`py-2 font-mono font-medium tabular-nums ${pnlF >= 0 ? "text-up" : "text-down"}`}>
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
                            className="input h-8 w-20 px-2 py-1 text-xs font-mono tabular-nums"
                          />
                          <input
                            aria-label={`Target for ${pos.symbol} ${pos.side}`}
                            placeholder="Target"
                            inputMode="decimal"
                            value={edit.target}
                            onChange={(e) => setPosEdits({ ...posEdits, [key]: { ...edit, target: e.target.value } })}
                            className="input h-8 w-20 px-2 py-1 text-xs font-mono tabular-nums"
                          />
                          <button onClick={() => saveLevels("fut", key, pos.symbol, pos.id)} className="btn-secondary h-8 px-2 text-xs">Save</button>
                        </div>
                        <p className="meta mt-1">
                          {pos.stop ? `Stop ${fmtP(pos.stop)} · ` : "No stop · "}{pos.target ? `Target ${fmtP(pos.target)}` : "No target"}
                        </p>
                      </td>
                      <td className="py-2 text-right">
                        <button onClick={() => closeFutures(pos.id)} className="btn-danger h-8 px-3 text-xs">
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
        <p className="mt-2 text-xs text-ink3">
          * Liquidation price is a rough estimate (isolated margin, maintenance margin ignored — a real exchange
          liquidates earlier). Paper futures never actually liquidate here; the price is shown so you learn what it
          means. Funding fees are not charged in this simulation.
        </p>
      </div>

      {/* Suggestions — "Invest here" */}
      <div className="card mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="section-title">Invest here — ideas to paper-trade</h2>
          <button onClick={loadSuggestions} className="btn-secondary h-8 px-3 text-xs">
            <IconRefresh /> Refresh ideas
          </button>
        </div>
        <p className="mt-1 text-sm text-ink2">
          Top ideas right now, from the analyser score and Signals (4H). Paper only, untested, not financial
          advice. A top pick is the strongest signal right now, not a guarantee. One click pre-fills the order
          form — you still check the numbers and confirm. Long ideas pre-fill a spot buy; Short ideas pre-fill
          a 1x paper futures short (spot can&apos;t short).
        </p>
        <p className="mt-2 text-xs font-medium text-warn">
          Paper only · untested · not financial advice — never a guarantee. These ideas have not been backtested.
        </p>
        {sugLoading && <p className="mt-4 text-sm text-ink3">Scanning all 10 coins for setups…</p>}
        {sugError && (<p className="mt-4 flex items-start gap-2 rounded-xl border border-line bg-card p-3 text-sm text-ink2"><IconAlert className="mt-0.5 shrink-0 text-down" /><span>{sugError}</span></p>)}
        {!sugLoading && !sugError && topSuggestions.length === 0 && (
          <p className="card-compact mt-4 text-sm text-ink2">
            No tradeable ideas right now — no setup scored high enough. That is normal; waiting is a position. Check
            the watchlist ideas below, or open the <Link href="/signals" className="text-accent-ink underline">Signals page</Link> for the full list.
          </p>
        )}
        {!sugLoading && topSuggestions.length > 0 && (
          <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {topSuggestions.map((s) => {
              const live = prices[s.symbol] ?? s.priceAtPublish;
              return (
                <div key={s.id} className="card-compact">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium text-ink">{s.base} <span className="meta">/ USDT · {s.timeframe}</span></p>
                    <span className={directionPill(s.direction)}>{s.direction}</span>
                  </div>
                  <p className="mt-1 text-sm text-ink2">{STRATEGY_LABELS[s.strategy]}</p>
                  <div className="mt-2 flex items-end justify-between">
                    <p className="font-mono text-2xl font-medium tabular-nums text-accent-ink">{s.score}<span className="meta">/100</span></p>
                    <p className="meta">Live {fmtP(live)}</p>
                  </div>
                  <dl className="mt-2 space-y-1 text-xs text-ink2">
                    <div className="flex justify-between"><dt className="text-ink3">Entry zone</dt><dd className="figure">{fmtP(s.entryLow)} – {fmtP(s.entryHigh)}</dd></div>
                    <div className="flex justify-between"><dt className="text-ink3">Stop — if this hits, you&apos;re out</dt><dd className="figure text-down">{fmtP(s.stop)}</dd></div>
                    <div className="flex justify-between"><dt className="text-ink3">Target 1 / Target 2</dt><dd className="figure text-up">{fmtP(s.target1)} ({s.target1R}R) / {fmtP(s.target2)} ({s.target2R}R)</dd></div>
                    <div className="flex justify-between"><dt className="text-ink3">Suggested size (1% risk)</dt><dd className="figure">{fmtUsd(s.positionSizeUsd)}</dd></div>
                  </dl>
                  <p className="mt-2 text-xs leading-relaxed text-ink2">{s.reasoning[0]}</p>
                  <button
                    onClick={() => prefillFromSignal(s)}
                    className="btn-primary mt-3 w-full"
                  >
                    Paper trade this →
                  </button>
                  <p className="meta mt-1.5 text-center">
                    {s.direction === "Long" ? "Pre-fills a spot buy." : "Pre-fills a 1x paper futures short."} You confirm it — nothing is bought automatically.
                  </p>
                </div>
              );
            })}
          </div>
        )}
        {!sugLoading && otherSuggestions.length > 0 && (
          <div className="mt-5">
            <h3 className="section-label">More ideas — short, range and watch go to your paper watchlist</h3>
            <div className="mt-2 space-y-2">
              {otherSuggestions.slice(0, 5).map((s) => (
                <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-deep p-3 text-sm">
                  <p className="text-ink2">
                    <span className="font-medium text-ink">{s.base}</span> · {STRATEGY_LABELS[s.strategy]} · score <span className="font-mono tabular-nums">{s.score}/100</span> ·{" "}
                    <span className="text-ink3">{s.direction === "Watch" ? "No setup yet — waiting for a trigger." : s.reasoning[0]}</span>
                  </p>
                  <div className="flex items-center gap-2">
                    <span className={directionPill(s.direction)}>{s.direction}</span>
                    {s.direction === "Short" ? (
                      <button onClick={() => prefillFromSignal(s)} className="btn-primary h-8 px-3 text-xs">
                        Paper short it (1x) →
                      </button>
                    ) : isSymbolWatched(watchlist, s.symbol) ? (
                      <button onClick={() => removeWatchlistBySymbol(s.symbol)} className="btn-secondary h-8 px-3 text-xs">
                        <IconCheck /> Watching — tap to remove
                      </button>
                    ) : (
                      <button onClick={() => addToWatchlist(s)} className="btn-secondary h-8 px-3 text-xs">
                        <IconEye /> Add to watchlist
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        <p className="meta mt-3">
          {sugGeneratedAt ? `Ideas generated ${sugGeneratedAt.toLocaleTimeString()} · ` : ""}Levels are computed from live
          price, ATR and swing levels — never invented. Full reasoning, scenario tree and kill-switch checks live on the{" "}
          <Link href="/signals" className="text-accent-ink underline">Signals page</Link>.
        </p>
      </div>

      {/* Paper watchlist — always visible, so adding has immediate visible feedback */}
      <div ref={watchlistRef} className="card mt-6 scroll-mt-24">
        <h2 className="section-title">Your watchlist <span className="meta">— short / range / watch ideas you saved, with live status</span></h2>
        {watchlist.length === 0 ? (
          <p className="mt-2 text-sm text-ink3">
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
                <div key={w.id} className="rounded-xl border border-line bg-deep p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium text-ink">{w.base} · {w.direction} · {STRATEGY_LABELS[w.strategy]} · {w.timeframe}</p>
                    <div className="flex items-center gap-2">
                      <span className={`font-mono text-xs font-medium tabular-nums ${st.status === "Stopped out" ? "text-down" : st.status === "Target hit" ? "text-up" : st.status === "Invalidated" ? "text-warn" : "text-ink3"}`}>{st.status}</span>
                      <button onClick={() => removeWatchlist(w.id)} className="btn-secondary h-8 px-2 text-xs">Remove</button>
                    </div>
                  </div>
                  <p className="mt-1 font-mono text-xs tabular-nums text-ink2">
                    Entry {w.entryMid > 0 ? `${fmtP(w.entryLow)} – ${fmtP(w.entryHigh)}` : "—"} · Stop {fmtP(w.stop)} · TP1 {w.target1 > 0 ? fmtP(w.target1) : "—"} · TP2 {w.target2 > 0 ? fmtP(w.target2) : "—"} · Live {fmtP(livePrice)}
                  </p>
                  <p className="meta mt-1">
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
        <div className="card mt-6">
          <h2 className="section-title">Copy-trading activity</h2>
          <p className="mt-1 text-sm text-ink2">
            You are following {follows.length} leader(s). Trades copied from a leader appear in your trade history
            below with that leader as the source. Copy trading copies risk too.
          </p>
          <ul className="mt-3 space-y-1 text-sm text-ink2">
            {follows.map((f) => (
              <li key={f.leaderId}>
                • {f.leaderId} — allocation <span className="figure">{fmtUsd(f.allocation)}</span> virtual · followed{" "}
                {new Date(f.followedAt).toLocaleDateString()}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* History */}
      <div className="card mt-6">
        <h2 className="section-title">Trade history</h2>
        {state.trades.length === 0 ? (
          <p className="mt-2 text-sm text-ink3">No trades yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="table-head">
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
                  <tr key={t.id} className="table-row">
                    <td className="py-2 meta">{new Date(t.time).toLocaleString()}</td>
                    <td className="py-2 font-medium text-ink">{t.symbol.replace("USDT", "")}</td>
                    <td className={`py-2 font-mono font-medium tabular-nums ${t.side === "BUY" || t.side === "LONG" ? "text-up" : "text-down"}`}>{t.side}</td>
                    <td className="py-2 font-mono tabular-nums text-ink2">
                      {t.kind === "futures" ? `Futures${t.leverage ? ` ${t.leverage}x` : ""}` : "Spot"}
                    </td>
                    <td className="py-2 font-mono tabular-nums text-ink2">{t.qty.toFixed(6)}</td>
                    <td className="py-2 font-mono tabular-nums text-ink2">{fmtUsd(t.price, 2)}</td>
                    <td className="py-2 font-mono tabular-nums text-ink2">{fmtUsd(t.fee)}</td>
                    <td className="py-2 text-ink3">{t.source === "manual" ? "Manual" : t.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="meta mt-4">
          Saved in this browser only (localStorage). <Link href="/strategies" className="text-accent-ink">What is paper trading? →</Link>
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
