"use client";
import { useMemo, useState } from "react";

// Pure maths only — no market data, no invented figures.
// size ($) = risk ($) ÷ stop distance (%)
// risk ($) = account ($) × risk (%)
// R-multiple = |target − entry| ÷ |entry − stop|
export default function RiskCalculator() {
  const [account, setAccount] = useState("10000");
  const [riskPct, setRiskPct] = useState("1");
  const [entry, setEntry] = useState("");
  const [stop, setStop] = useState("");
  const [tp1, setTp1] = useState("");
  const [tp2, setTp2] = useState("");

  const calc = useMemo(() => {
    const acc = parseFloat(account);
    const risk = parseFloat(riskPct);
    const e = parseFloat(entry);
    const s = parseFloat(stop);
    const t1 = parseFloat(tp1);
    const t2 = parseFloat(tp2);
    if (!acc || acc <= 0 || !risk || risk <= 0 || !e || e <= 0 || !s || s <= 0 || s === e) return null;
    const riskUsd = (acc * risk) / 100;
    const stopDistPct = (Math.abs(e - s) / e) * 100;
    const positionUsd = riskUsd / (stopDistPct / 100);
    const qty = positionUsd / e;
    const r = (t: number) => (Number.isFinite(t) && t > 0 ? Math.abs(t - e) / Math.abs(e - s) : null);
    return {
      riskUsd,
      stopDistPct,
      positionUsd,
      qty,
      tp1R: r(t1),
      tp2R: r(t2),
      dailyCapUsd: acc * 0.03,
      capped: positionUsd > acc,
    };
  }, [account, riskPct, entry, stop, tp1, tp2]);

  return (
    <div className="card">
      <h2 className="section-title">Risk calculator — size every trade from its stop</h2>
      <p className="mt-1 text-sm text-ink2">
        Pure maths, no market data. Position size = (account × risk%) ÷ stop distance. Default risk 1% — the sourced
        default is 0.5–1% per trade (max 2%); the house rule starts at 1%. No leverage anywhere.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="field-label">Account size ($)</span>
          <input type="number" min="0" step="any" value={account} onChange={(e) => setAccount(e.target.value)} className="input" />
        </label>
        <label className="block">
          <span className="field-label">Risk per trade (%)</span>
          <input type="number" min="0" step="any" value={riskPct} onChange={(e) => setRiskPct(e.target.value)} className="input" />
        </label>
        <label className="block">
          <span className="field-label">Entry price ($)</span>
          <input type="number" min="0" step="any" value={entry} onChange={(e) => setEntry(e.target.value)} placeholder="e.g. 90000" className="input" />
        </label>
        <label className="block">
          <span className="field-label">Stop price ($)</span>
          <input type="number" min="0" step="any" value={stop} onChange={(e) => setStop(e.target.value)} placeholder="e.g. 88000" className="input" />
        </label>
        <label className="block">
          <span className="field-label">Target 1 / TP1 price ($) — optional</span>
          <input type="number" min="0" step="any" value={tp1} onChange={(e) => setTp1(e.target.value)} placeholder="e.g. 94000" className="input" />
        </label>
        <label className="block">
          <span className="field-label">Target 2 / TP2 price ($) — optional</span>
          <input type="number" min="0" step="any" value={tp2} onChange={(e) => setTp2(e.target.value)} placeholder="e.g. 96000" className="input" />
        </label>
      </div>

      {!calc ? (
        <p className="mt-4 rounded-xl border border-line bg-deep p-3 text-sm text-ink2">
          Enter an account size, a risk %, an entry price and a stop price (different from entry) to see the size.
        </p>
      ) : (
        <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          <div className="flex justify-between rounded-xl bg-deep p-3"><dt className="text-ink2">Risk in $</dt><dd className="font-mono font-medium tabular-nums text-ink">${calc.riskUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })}</dd></div>
          <div className="flex justify-between rounded-xl bg-deep p-3"><dt className="text-ink2">Stop distance</dt><dd className="font-mono font-medium tabular-nums text-ink">{calc.stopDistPct.toFixed(2)}%</dd></div>
          <div className="flex justify-between rounded-xl bg-deep p-3"><dt className="text-ink2">Position size</dt><dd className="font-mono font-medium tabular-nums text-up">${calc.positionUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })} ({calc.qty.toFixed(6)} units)</dd></div>
          <div className="flex justify-between rounded-xl bg-deep p-3"><dt className="text-ink2">TP1 R-multiple</dt><dd className="font-mono font-medium tabular-nums text-ink">{calc.tp1R !== null ? `${calc.tp1R.toFixed(2)}R` : "— (enter TP1)"}</dd></div>
          <div className="flex justify-between rounded-xl bg-deep p-3"><dt className="text-ink2">TP2 R-multiple</dt><dd className="font-mono font-medium tabular-nums text-ink">{calc.tp2R !== null ? `${calc.tp2R.toFixed(2)}R` : "— (enter TP2)"}</dd></div>
          <div className="flex justify-between rounded-xl bg-deep p-3"><dt className="text-ink2">Daily loss cap (3%)</dt><dd className="font-mono font-medium tabular-nums text-warn">${calc.dailyCapUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })} — stop trading for the day if hit</dd></div>
        </dl>
      )}
      {calc?.capped && (
        <p className="mt-3 rounded-xl border border-line bg-deep p-3 text-sm text-ink2">
          Position size (${calc.positionUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}) is larger than the
          account — the stop is very tight relative to the risk. That is the maths telling you the trade needs a wider
          stop or smaller risk %, not a reason to add leverage.
        </p>
      )}
      <p className="mt-3 text-xs text-ink3">
        Daily-loss-cap note: on a $10,000 account the 3% cap is $300 — three losing trades at 1% risk each hits it.
        The Bible&apos;s daily rule is also &ldquo;3 losses and stop for the day&rdquo; (Video 15, Nav / PropFirmTrader).
        Worked check from Binance Academy: $10,000 account, 1% risk = $100; stop 5% below entry → size = $100 ÷ 5% =
        $2,000. Educational only — not financial advice.
      </p>
    </div>
  );
}
