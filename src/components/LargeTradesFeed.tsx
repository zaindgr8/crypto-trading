"use client";
import { useEffect, useState } from "react";
import { fmtUsd } from "@/lib/crypto";
import { agoLabel, fetchLargeTrades, type LargeTrade } from "@/lib/live";

/** Large exchange trades for one coin, refreshed live.
 *  Labelled honestly: LARGE-EXCHANGE-TRADES PROXY — not wallet tracking. */
export default function LargeTradesFeed({ symbol }: { symbol: string }) {
  const [trades, setTrades] = useState<LargeTrade[]>([]);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const t = await fetchLargeTrades(symbol, 50_000, 200);
      if (cancelled) return;
      setTrades(t);
      setBlocked(t.length === 0);
      setUpdatedAt(Date.now());
    };
    load();
    const id = setInterval(load, 15_000);
    return () => { cancelled = true; clearInterval(id); };
  }, [symbol]);

  const buys = trades.filter((t) => t.side === "BUY").reduce((a, t) => a + t.notional, 0);
  const sells = trades.filter((t) => t.side === "SELL").reduce((a, t) => a + t.notional, 0);
  const total = buys + sells;

  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 shadow-md shadow-black/30">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-white">Large trades — live</h2>
        <span className="text-xs text-zinc-500">{updatedAt ? `Updated ${agoLabel(updatedAt, now)}` : "Loading…"}</span>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-zinc-500">
        PROXY — single trades over $50k on Binance spot in the last few minutes. Large-exchange-trades proxy, NOT wallet
        tracking. Whales can also sell into retail — a big buy alone is never a buy signal.
      </p>
      {blocked ? (
        <p className="mt-3 text-sm text-amber-300">Binance trades feed blocked from this connection right now — showing the volume/flow proxy in the score instead.</p>
      ) : (
        <>
          <p className="mt-3 text-sm text-zinc-300">
            Large buys <b className="text-emerald-300">{fmtUsd(buys, 0)}</b> · Large sells{" "}
            <b className="text-red-300">{fmtUsd(sells, 0)}</b>
            {total > 0 && <> · Buy share <b className="text-white">{Math.round((buys / total) * 100)}%</b></>}
          </p>
          <ul className="mt-3 space-y-1.5 text-sm">
            {trades.slice(0, 6).map((t) => (
              <li key={t.id} className="flex justify-between gap-2">
                <span className={t.side === "BUY" ? "font-bold text-emerald-400" : "font-bold text-red-400"}>{t.side}</span>
                <span className="text-zinc-300">{t.qty.toFixed(4)} {symbol.replace("USDT", "")} @ {fmtUsd(t.price, 2)}</span>
                <span className="font-bold text-white">{fmtUsd(t.notional, 0)}</span>
              </li>
            ))}
            {trades.length === 0 && <li className="text-zinc-500">No trades over $50k in the last window.</li>}
          </ul>
        </>
      )}
    </div>
  );
}
