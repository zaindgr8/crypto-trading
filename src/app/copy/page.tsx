"use client";
import { useEffect, useState } from "react";
import RequireAuth from "@/components/RequireAuth";
import Link from "next/link";
import { IconAlert, IconCheck, IconInfo } from "@/components/icons";
import { useLiveTickers } from "@/lib/live";
import { fetchKlines, fetchTicker, scoreCoin } from "@/lib/crypto";
import {
  COINS,
  COPY_KEY,
  LEADERS,
  PAPER_FEE_PCT,
  PAPER_KEY,
  emptyPaper,
  fmtUsd,
  type CopyFollow,
  type PaperState,
} from "@/lib/crypto";

function CopyPageInner() {
  const [follows, setFollows] = useState<CopyFollow[]>([]);
  const [allocs, setAllocs] = useState<Record<string, string>>({ "trend-whale": "1000", "smc-sniper": "500", "grid-funding": "1000" });
  const [msg, setMsg] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [signals, setSignals] = useState<Record<string, { signal: string; reason: string }>>({});
  const [signalAt, setSignalAt] = useState<Date | null>(null);

  // Live prices via WebSocket stream; leader signals re-evaluate every 30s
  // from fresh BTC/ETH scores.
  const { ticks, status: liveStatus } = useLiveTickers();
  const prices: Record<string, number> = {};
  for (const [sym, t] of Object.entries(ticks)) prices[sym] = t.price;

  useEffect(() => {
    try {
      setFollows(JSON.parse(localStorage.getItem(COPY_KEY) ?? "[]") as CopyFollow[]);
    } catch {
      setFollows([]);
    }
    setLoaded(true);
    let cancelled = false;
    const evalSignals = async () => {
      try {
        const [btcT, btcK, ethT, ethK] = await Promise.all([
          fetchTicker("BTCUSDT"), fetchKlines("BTCUSDT", "4h", 200),
          fetchTicker("ETHUSDT"), fetchKlines("ETHUSDT", "4h", 200),
        ]);
        if (cancelled) return;
        const btc = scoreCoin(btcK.klines, btcT.ticker);
        const eth = scoreCoin(ethK.klines, ethT.ticker);
        const btcLast = btcK.klines[btcK.klines.length - 1];
        const swept = btcLast.low < btc.swingLow * 1.001 && btcLast.close > btc.swingLow;
        setSignals({
          "trend-whale": btc.breakdown.total >= 60
            ? { signal: "LONG", reason: `BTC score ${btc.breakdown.total} — trend aligned` }
            : { signal: "WAIT", reason: `BTC score ${btc.breakdown.total} — below 60` },
          "smc-sniper": swept
            ? { signal: "LONG", reason: "BTC swept below swing low and reclaimed it" }
            : { signal: "WAIT", reason: "No sweep + reclaim on BTC 4h right now" },
          "grid-funding": eth.breakdown.total >= 45 && eth.breakdown.total < 60
            ? { signal: "RANGE", reason: `ETH score ${eth.breakdown.total} — in range, grid conditions` }
            : { signal: "WAIT", reason: `ETH score ${eth.breakdown.total} — ${eth.breakdown.total >= 60 ? "trending, grid paused" : "too weak, grid paused"}` },
        });
        setSignalAt(new Date());
      } catch { /* signals stay empty */ }
    };
    evalSignals();
    const id = setInterval(evalSignals, 30_000);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(COPY_KEY, JSON.stringify(follows));
  }, [follows, loaded]);

  function isFollowing(id: string) {
    return follows.some((f) => f.leaderId === id);
  }

  function toggleFollow(id: string) {
    if (isFollowing(id)) {
      setFollows(follows.filter((f) => f.leaderId !== id));
      setMsg(`Unfollowed ${id}. No more signals from this leader will be copied.`);
    } else {
      const allocation = Number(allocs[id] ?? "");
      if (!allocation || allocation <= 0) {
        setMsg("Enter an allocation amount first (virtual USDT).");
        return;
      }
      setFollows([...follows, { leaderId: id, allocation, followedAt: Date.now() }]);
      setMsg(`Following ${id} with ${fmtUsd(allocation)} virtual allocation. Its signals will appear in your paper-trading activity feed when you copy a signal below.`);
    }
  }

  // Copy a leader's current signal as a real paper trade (manual copy, one tap).
  // Signal logic is deliberately simple and shown on the card: Trend = BTC long when
  // the market is trending, SMC = BTC long on a sweep/reclaim, Grid = ETH range trade.
  // This keeps copy trading honest: you see the rule, you press copy, it books a paper trade.
  function copySignal(leaderId: string, symbol: string) {
    const follow = follows.find((f) => f.leaderId === leaderId);
    if (!follow) {
      setMsg("Follow this leader first, then copy its signal.");
      return;
    }
    const price = prices[symbol];
    if (!price) {
      setMsg("Live price not loaded yet — wait a second and try again.");
      return;
    }
    const usd = Math.min(follow.allocation, 1000);
    let paper: PaperState;
    try {
      paper = JSON.parse(localStorage.getItem(PAPER_KEY) ?? "") as PaperState;
    } catch {
      paper = emptyPaper();
    }
    const fee = usd * PAPER_FEE_PCT;
    if (usd + fee > paper.cash) {
      setMsg(`Not enough paper cash (${fmtUsd(paper.cash)}) to copy ${fmtUsd(usd)} from ${leaderId}.`);
      return;
    }
    const qty = usd / price;
    const h = paper.holdings[symbol] ?? { qty: 0, avgCost: 0 };
    h.avgCost = (h.qty * h.avgCost + qty * price) / (h.qty + qty);
    h.qty += qty;
    paper.holdings[symbol] = h;
    paper.cash -= usd + fee;
    paper.trades.unshift({ id: `${Date.now()}`, time: Date.now(), symbol, side: "BUY", qty, price, fee, total: usd, source: leaderId });
    localStorage.setItem(PAPER_KEY, JSON.stringify(paper));
    setMsg(`Copied ${leaderId}: bought ${qty.toFixed(6)} ${symbol.replace("USDT", "")} at ${fmtUsd(price)} for ${fmtUsd(usd)} virtual. See it in Paper Trading → Trade history.`);
  }

  return (
    <div className="container-app py-8">
      <h1 className="page-title">Copy Trading</h1>
      <p className="mt-2 text-sm">
        <Link href="/dashboard" className="font-medium text-accent-ink hover:underline">View live dashboard →</Link>
        <span className="text-ink3"> — track every leader&apos;s results in real time.</span>
      </p>
      <p className="mt-1 max-w-3xl text-ink2">
        Follow a paper strategy and copy its signals into your paper portfolio. These leaders are{" "}
        <strong className="font-medium text-ink">simulated paper strategies, not real people</strong> — their performance is derived from
        the same live-signal rules in the Analyser, not from real trader history. We do not invent real traders or
        real returns.
      </p>
      <p className="honesty mt-3 flex items-start gap-2">
        <IconAlert className="mt-0.5 shrink-0 text-warn" />
        <span>Copy trading copies risk too. A leader can lose money in paper, and it can lose money live. Past paper
        performance is not a guarantee of future results. Start with a small virtual allocation.</span>
      </p>
      <p className="live-line mt-3">
        <span className={liveStatus === "LIVE" ? "live-dot" : liveStatus === "RECONNECTING" ? "live-dot-warn" : "live-dot-down"} />
        {liveStatus === "LIVE" ? "Live — prices streaming" : liveStatus === "RECONNECTING" ? "Reconnecting — polling every 8s" : "Offline"}
        {signalAt && <span className="meta ml-2">Signals re-evaluated {signalAt.toLocaleTimeString()} · every 30s</span>}
      </p>
      {msg && (<div className="card-compact mt-4 flex items-start gap-2 text-sm text-ink2"><IconInfo className="mt-0.5" /><p>{msg}</p></div>)}

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        {LEADERS.map((l) => {
          const following = isFollowing(l.id);
          const follow = follows.find((f) => f.leaderId === l.id);
          return (
            <div key={l.id} className="card flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-medium text-ink">{l.name}</h2>
                  <p className="text-sm text-accent-ink">{l.strategy}</p>
                </div>
                <span className="meta">Simulated · paper</span>
              </div>
              <p className="mt-3 flex-1 text-sm leading-relaxed text-ink2">{l.description}</p>
              <dl className="mt-4 space-y-1.5 text-sm">
                <div className="flex justify-between"><dt className="text-ink3">Timeframe</dt><dd className="figure">{l.timeframe}</dd></div>
                <div className="flex justify-between"><dt className="text-ink3">Coins</dt><dd className="figure">{l.coins}</dd></div>
                <div className="flex justify-between"><dt className="text-ink3">Risk</dt><dd className="figure">{l.risk}</dd></div>
                <div className="flex justify-between"><dt className="text-ink3">Target R:R</dt><dd className="figure">{l.targetRR}</dd></div>
                <div className="flex justify-between"><dt className="text-ink3">Win rate</dt><dd className="figure">{l.winRateSim}</dd></div>
                <div className="flex justify-between"><dt className="text-ink3">Monthly</dt><dd className="figure">{l.monthlySim}</dd></div>
              </dl>
              {signals[l.id] && (
                <p className="mt-3 rounded-xl border border-line bg-deep p-3 text-sm">
                  <span className={`font-mono font-medium tabular-nums ${signals[l.id].signal === "LONG" ? "text-up" : signals[l.id].signal === "RANGE" ? "text-warn" : "text-ink2"}`}>
                    Live signal: {signals[l.id].signal}
                  </span>
                  <span className="text-ink2"> — {signals[l.id].reason}</span>
                </p>
              )}
              <p className="mt-3 rounded-lg border border-line bg-deep p-3 text-xs leading-relaxed text-ink3">
                <span className="font-medium text-ink2">Rule:</span> {l.rule}
              </p>

              {following && follow ? (
                <div className="mt-4">
                  <p className="flex items-center gap-2 text-sm font-medium text-up"><IconCheck /> Following — <span className="figure">{fmtUsd(follow.allocation)}</span> virtual allocated</p>
                  <div className="mt-3 flex gap-2">
                    <button
                      onClick={() => copySignal(l.id, l.id === "grid-funding" ? "ETHUSDT" : "BTCUSDT")}
                      className="btn-primary flex-1"
                    >
                      Copy latest signal ({l.id === "grid-funding" ? "ETH" : "BTC"})
                    </button>
                    <button onClick={() => toggleFollow(l.id)} className="btn-secondary">
                      Unfollow
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-ink3">
                    Copy books a paper BUY of up to $1,000 virtual from your allocation at the live price. Check it in{" "}
                    <Link href="/paper" className="text-accent-ink">Paper Trading →</Link>
                  </p>
                </div>
              ) : (
                <div className="mt-4 flex gap-2">
                  <input
                    inputMode="decimal"
                    placeholder="Allocation USDT"
                    value={allocs[l.id] ?? ""}
                    onChange={(e) => setAllocs({ ...allocs, [l.id]: e.target.value })}
                    className="input font-mono tabular-nums"
                  />
                  <button onClick={() => toggleFollow(l.id)} className="btn-primary shrink-0">
                    Follow
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="card mt-8">
        <h2 className="section-title">How copy trading works here</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-ink2">
          <li>Pick a leader and set a virtual allocation. Nothing is deducted until you copy a signal.</li>
          <li>Press “Copy latest signal” — it books a paper trade in your portfolio, labelled with the leader as its source.</li>
          <li>That trade appears in Paper Trading → Trade history, and in the copy-trading activity box there.</li>
          <li>Unfollow anytime. You can also trade manually in Paper Trading — the two work together.</li>
        </ol>
        <p className="meta mt-3">
          Live copy trading with real money is not in v1. When it comes, it will use your own exchange API keys, with
          limits you set, and never with withdraw permission.
        </p>
      </div>
      <div className="h-8" />
    </div>
  );
}

export default function CopyPage() {
  return (
    <RequireAuth>
      <CopyPageInner />
    </RequireAuth>
  );
}
