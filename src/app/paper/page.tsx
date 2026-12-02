"use client";
import { useEffect, useState } from "react";
import RequireAuth from "@/components/RequireAuth";
import Link from "next/link";
import { useLiveTickers } from "@/lib/live";
import {
  COINS,
  COPY_KEY,
  PAPER_FEE_PCT,
  PAPER_KEY,
  STARTING_CASH,
  emptyPaper,
  fmtUsd,
  portfolioValue,
  unrealisedPnl,
  type CopyFollow,
  type PaperState,
} from "@/lib/crypto";

function loadPaper(): PaperState {
  try {
    const raw = localStorage.getItem(PAPER_KEY);
    if (raw) return JSON.parse(raw) as PaperState;
  } catch {
    // fall through
  }
  return emptyPaper();
}

function PaperPageInner() {
  const [state, setState] = useState<PaperState>(emptyPaper);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [follows, setFollows] = useState<CopyFollow[]>([]);
  const [loaded, setLoaded] = useState(false);

  // Live prices: Binance WebSocket stream, REST polling fallback — portfolio
  // re-values live, no reload needed.
  const { ticks, status: liveStatus } = useLiveTickers();
  const prices: Record<string, number> = {};
  for (const [sym, t] of Object.entries(ticks)) prices[sym] = t.price;

  useEffect(() => {
    setState(loadPaper());
    try {
      setFollows(JSON.parse(localStorage.getItem(COPY_KEY) ?? "[]") as CopyFollow[]);
    } catch {
      setFollows([]);
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(PAPER_KEY, JSON.stringify(state));
  }, [state, loaded]);

  // Live re-valuation snapshot: record portfolio value every 30s while holding.
  useEffect(() => {
    if (!loaded || Object.keys(state.holdings).length === 0) return;
    const id = setInterval(() => {
      setState((cur) => {
        const v = portfolioValue(cur, prices);
        const last = cur.equityHistory[cur.equityHistory.length - 1];
        if (last && Math.abs(v - last.value) < 0.01) return cur;
        return { ...cur, equityHistory: [...cur.equityHistory.slice(-100), { t: Date.now(), value: v }] };
      });
    }, 30_000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, Object.keys(state.holdings).join(",")]);

  const value = portfolioValue(state, prices);
  const pnl = value - STARTING_CASH;
  const unreal = unrealisedPnl(state, prices);
  const pnlPct = (pnl / STARTING_CASH) * 100;

  function recordEquity(next: PaperState) {
    const v = portfolioValue(next, prices);
    next.equityHistory = [...next.equityHistory.slice(-100), { t: Date.now(), value: v }];
  }

  function trade(symbol: string, side: "BUY" | "SELL", source = "manual") {
    const price = prices[symbol];
    if (!price) {
      setMsg("Live price not loaded yet — wait a second and try again.");
      return;
    }
    const usd = Number(amounts[symbol] ?? "");
    if (!usd || usd <= 0) {
      setMsg("Enter a USDT amount first.");
      return;
    }
    const next: PaperState = JSON.parse(JSON.stringify(state)) as PaperState;
    const fee = usd * PAPER_FEE_PCT;
    if (side === "BUY") {
      if (usd + fee > next.cash) {
        setMsg(`Not enough cash — you have ${fmtUsd(next.cash)} (amount + 0.1% fee).`);
        return;
      }
      const qty = usd / price;
      const h = next.holdings[symbol] ?? { qty: 0, avgCost: 0 };
      h.avgCost = (h.qty * h.avgCost + qty * price) / (h.qty + qty);
      h.qty += qty;
      next.holdings[symbol] = h;
      next.cash -= usd + fee;
      next.trades.unshift({ id: `${Date.now()}`, time: Date.now(), symbol, side, qty, price, fee, total: usd, source });
      setMsg(`Bought ${qty.toFixed(6)} ${symbol.replace("USDT", "")} at ${fmtUsd(price)} — fee ${fmtUsd(fee)}. Paper only.`);
    } else {
      const h = next.holdings[symbol];
      const qty = usd / price;
      if (!h || h.qty < qty) {
        setMsg(`Not enough ${symbol.replace("USDT", "")} — you hold ${h ? h.qty.toFixed(6) : "0"}.`);
        return;
      }
      const realised = qty * (price - h.avgCost);
      next.realisedPnl += realised;
      h.qty -= qty;
      if (h.qty < 0.00000001) delete next.holdings[symbol];
      next.cash += usd - fee;
      next.trades.unshift({ id: `${Date.now()}`, time: Date.now(), symbol, side, qty, price, fee, total: usd, source });
      setMsg(`Sold ${qty.toFixed(6)} ${symbol.replace("USDT", "")} at ${fmtUsd(price)} — realised P&L ${fmtUsd(realised)}. Paper only.`);
    }
    recordEquity(next);
    setState(next);
  }

  function reset() {
    if (!confirm("Reset paper trading? This clears all holdings, trades and P&L and restores $10,000 virtual USDT.")) return;
    setState(emptyPaper());
    setMsg("Paper portfolio reset to $10,000 virtual USDT.");
  }

  // Equity chart (simple SVG polyline)
  const hist = state.equityHistory;
  const maxV = Math.max(...hist.map((h) => h.value), STARTING_CASH);
  const minV = Math.min(...hist.map((h) => h.value), STARTING_CASH);
  const span = maxV - minV || 1;
  const points = hist
    .map((h, i) => `${(i / Math.max(1, hist.length - 1)) * 100},${100 - ((h.value - minV) / span) * 90 - 5}`)
    .join(" ");

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-3xl font-black text-white">Paper Trading</h1>
      <p className="mt-1 text-zinc-400">
        Virtual $10,000 USDT, real live prices. No real money, no live trading. Prove a strategy for 30+ days before
        risking a dollar. Paper fee: 0.1% per trade.
      </p>
      <p className="mt-2 text-xs">
        <span className={`rounded-full px-2.5 py-1 font-bold ${liveStatus === "LIVE" ? "bg-emerald-500/15 text-emerald-300" : liveStatus === "RECONNECTING" ? "bg-amber-500/15 text-amber-300" : "bg-red-500/15 text-red-300"}`}>
          {liveStatus === "LIVE" ? "● LIVE — prices streaming, portfolio re-values live" : liveStatus === "RECONNECTING" ? "◐ RECONNECTING — polling every 8s" : "○ OFFLINE"}
        </span>
      </p>

      {/* Summary */}
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Portfolio value", value: fmtUsd(value), tone: "text-white" },
          { label: "Cash (USDT)", value: fmtUsd(state.cash), tone: "text-white" },
          { label: "Total P&L", value: `${pnl >= 0 ? "+" : ""}${fmtUsd(pnl)} (${pnlPct.toFixed(2)}%)`, tone: pnl >= 0 ? "text-emerald-400" : "text-red-400" },
          { label: "Unrealised / Realised", value: `${fmtUsd(unreal)} / ${fmtUsd(state.realisedPnl)}`, tone: "text-white" },
        ].map((s) => (
          <div key={s.label} className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 shadow-md shadow-black/30">
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{s.label}</p>
            <p className={`mt-1 text-xl font-black ${s.tone}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {msg && <p className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200">{msg}</p>}

      {/* Equity chart */}
      <div className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30">
        <h2 className="font-bold text-white">Portfolio value over time</h2>
        {hist.length < 2 ? (
          <p className="mt-2 text-sm text-zinc-500">No trades yet — your chart grows as you trade. Starting value $10,000.</p>
        ) : (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="mt-3 h-32 w-full">
            <polyline points={points} fill="none" stroke="#10b981" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          </svg>
        )}
        <p className="mt-1 text-xs text-zinc-500">
          Range {fmtUsd(minV)} – {fmtUsd(maxV)} · {hist.length} recorded point(s)
        </p>
      </div>

      {/* Trade box */}
      <div className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-white">Buy / Sell at live price</h2>
          <button onClick={reset} className="rounded-lg border border-red-500/40 px-3 py-1.5 text-xs font-bold text-red-300 hover:bg-red-500/10">
            Reset portfolio
          </button>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {COINS.map((c) => {
            const price = prices[c.symbol];
            return (
              <div key={c.symbol} className="rounded-xl border border-zinc-800 bg-zinc-950 p-4 shadow-sm shadow-black/30 transition-all hover:border-zinc-600">
                <div className="flex items-baseline justify-between">
                  <p className="font-bold text-white">
                    {c.base} <span className="font-normal text-zinc-500">/ USDT</span>
                  </p>
                  <p className="font-bold text-emerald-300">{price ? fmtUsd(price, price < 10 ? 4 : 2) : "loading…"}</p>
                </div>
                <div className="mt-3 flex gap-2">
                  <input
                    inputMode="decimal"
                    placeholder="Amount USDT"
                    value={amounts[c.symbol] ?? ""}
                    onChange={(e) => setAmounts({ ...amounts, [c.symbol]: e.target.value })}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white placeholder:text-zinc-500 transition-colors focus:border-emerald-500 focus:outline-none"
                  />
                  <button onClick={() => trade(c.symbol, "BUY")} className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-bold text-zinc-950 shadow-md shadow-emerald-500/25 transition-all hover:bg-emerald-400 active:scale-95">
                    Buy
                  </button>
                  <button onClick={() => trade(c.symbol, "SELL")} className="rounded-lg bg-red-500 px-4 py-2 text-sm font-bold text-white shadow-md shadow-red-500/25 transition-all hover:bg-red-400 active:scale-95">
                    Sell
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Holdings */}
      <div className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30">
        <h2 className="font-bold text-white">Holdings</h2>
        {Object.keys(state.holdings).length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">Nothing held yet. Buy a coin above to start.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400">
                  <th className="py-2">Coin</th>
                  <th className="py-2">Qty</th>
                  <th className="py-2">Avg cost</th>
                  <th className="py-2">Live price</th>
                  <th className="py-2">Value</th>
                  <th className="py-2">P&L</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(state.holdings).map(([sym, h]) => {
                  const p = prices[sym] ?? 0;
                  const pnlH = h.qty * (p - h.avgCost);
                  return (
                    <tr key={sym} className="border-b border-zinc-800/60">
                      <td className="py-2 font-bold text-white">{sym.replace("USDT", "")}</td>
                      <td className="py-2 text-zinc-300">{h.qty.toFixed(6)}</td>
                      <td className="py-2 text-zinc-300">{fmtUsd(h.avgCost, 2)}</td>
                      <td className="py-2 text-zinc-300">{p ? fmtUsd(p, 2) : "—"}</td>
                      <td className="py-2 text-white">{fmtUsd(h.qty * p)}</td>
                      <td className={`py-2 font-bold ${pnlH >= 0 ? "text-emerald-400" : "text-red-400"}`}>{fmtUsd(pnlH)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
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
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400">
                  <th className="py-2">Time</th>
                  <th className="py-2">Coin</th>
                  <th className="py-2">Side</th>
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
                    <td className={`py-2 font-bold ${t.side === "BUY" ? "text-emerald-400" : "text-red-400"}`}>{t.side}</td>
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
