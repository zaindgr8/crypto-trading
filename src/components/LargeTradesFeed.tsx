"use client";
import { useEffect, useState } from "react";
import { IconAlert } from "@/components/icons";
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
    <div className="card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="section-title">Large trades — live</h2>
        <span className="meta">{updatedAt ? `Updated ${agoLabel(updatedAt, now)}` : "Loading…"}</span>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-ink3">
        Proxy — single trades over $50k on Binance spot in the last few minutes. Large-exchange-trades proxy, not wallet
        tracking. Whales can also sell into retail — a big buy alone is never a buy signal.
      </p>
      {blocked ? (
        <p className="mt-3 flex items-start gap-2 text-sm text-warn">
          <IconAlert className="mt-0.5 shrink-0" />
          <span>Binance trades feed blocked from this connection right now — showing the volume/flow proxy in the score instead.</span>
        </p>
      ) : (
        <>
          <p className="mt-3 text-sm text-ink2">
            Large buys <span className="figure text-up">{fmtUsd(buys, 0)}</span> · Large sells{" "}
            <span className="figure text-down">{fmtUsd(sells, 0)}</span>
            {total > 0 && <> · Buy share <span className="figure">{Math.round((buys / total) * 100)}%</span></>}
          </p>
          <ul className="mt-3 space-y-1.5 text-sm">
            {trades.slice(0, 6).map((t) => (
              <li key={t.id} className="flex justify-between gap-2 font-mono tabular-nums">
                <span className={t.side === "BUY" ? "font-medium text-up" : "font-medium text-down"}>{t.side}</span>
                <span className="text-ink2">{t.qty.toFixed(4)} {symbol.replace("USDT", "")} @ {fmtUsd(t.price, 2)}</span>
                <span className="font-medium text-ink">{fmtUsd(t.notional, 0)}</span>
              </li>
            ))}
            {trades.length === 0 && <li className="text-ink3">No trades over $50k in the last window.</li>}
          </ul>
        </>
      )}
    </div>
  );
}
