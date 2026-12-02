// TradeMate Dashboard logic — pure functions, easy to test in Node.
// All tracking here is PAPER ONLY and derived from the user's own paper
// trade history (localStorage). Nothing is a real trader's record.

import { fmtUsd, type PaperTrade } from "./crypto";

// --- Leader live signals: the exact rules /copy uses ---
// Trend + Whale: LONG when BTC score >= 60, else WAIT.
// SMC Sniper: LONG when the last BTC 4h candle swept below the swing low
//   and closed back above it, else WAIT.
// Grid / Funding: RANGE when ETH score is 45-60, else WAIT (trending or
//   too weak = grid paused).

export type LeaderSignal = { signal: "LONG" | "WAIT" | "RANGE"; reason: string; score: number };

export function leaderSignalsFromScores(
  btcScore: number,
  ethScore: number,
  swept: boolean,
): Record<string, LeaderSignal> {
  return {
    "trend-whale":
      btcScore >= 60
        ? { signal: "LONG", reason: `BTC score ${btcScore} — trend aligned`, score: btcScore }
        : { signal: "WAIT", reason: `BTC score ${btcScore} — below 60`, score: btcScore },
    "smc-sniper": swept
      ? { signal: "LONG", reason: "BTC swept below swing low and reclaimed it", score: btcScore }
      : { signal: "WAIT", reason: "No sweep + reclaim on BTC 4h right now", score: btcScore },
    "grid-funding":
      ethScore >= 45 && ethScore < 60
        ? { signal: "RANGE", reason: `ETH score ${ethScore} — in range, grid conditions`, score: ethScore }
        : {
            signal: "WAIT",
            reason: `ETH score ${ethScore} — ${ethScore >= 60 ? "trending, grid paused" : "too weak, grid paused"}`,
            score: ethScore,
          },
  };
}

// --- Per-leader results, from the user's copied paper trades only ---
// A "copied trade" is a paper trade whose source is the leader id (booked
// by pressing "Copy latest signal" on /copy). Copies today are spot BUYs
// only, so current value = qty x live price and unrealised P&L = current
// value - cost (cost = notional + fee). A copied trade counts as a WIN if
// its current value is above its cost — labelled honestly as paper /
// unrealised, never as a realised return.
//
// Realised P&L per leader is NOT tracked yet: when a copied position is
// sold, the sale is recorded with source "manual" / "stop" / "target", not
// with the leader id, so it cannot be attributed to a leader. Realised
// stays $0 until sales carry the leader's source — the dashboard says so
// instead of inventing a number.

export type LeaderStats = {
  trades: number; // opening copied trades
  inUsd: number; // total $ copied in (notional + fees)
  currentValue: number; // value of those coins at live prices
  unrealised: number; // currentValue - inUsd
  realised: number; // $0 today — see note above
  wins: number;
  losses: number;
  best: number | null; // best single copied trade, unrealised $
  worst: number | null; // worst single copied trade, unrealised $
  bestLabel: string | null;
  worstLabel: string | null;
};

export function leaderStats(leaderId: string, trades: PaperTrade[], prices: Record<string, number>): LeaderStats {
  const opens = trades.filter(
    (t) => t.source === leaderId && (t.side === "BUY" || t.side === "LONG" || t.side === "SHORT"),
  );
  let inUsd = 0;
  let currentValue = 0;
  let wins = 0;
  let losses = 0;
  let best: number | null = null;
  let worst: number | null = null;
  let bestLabel: string | null = null;
  let worstLabel: string | null = null;
  for (const t of opens) {
    const cost = t.total + t.fee;
    const live = prices[t.symbol] ?? t.price;
    // Mark-to-market value: long/buy = qty x live; short = cost - move.
    const value = t.side === "SHORT" ? Math.max(0, t.qty * (2 * t.price - live)) : t.qty * live;
    const pnl = value - cost;
    inUsd += cost;
    currentValue += value;
    if (pnl > 0) wins += 1;
    else if (pnl < 0) losses += 1;
    const label = `${t.side} ${t.qty.toFixed(6)} ${t.symbol.replace("USDT", "")} @ ${fmtUsd(t.price)}`;
    if (best === null || pnl > best) {
      best = pnl;
      bestLabel = label;
    }
    if (worst === null || pnl < worst) {
      worst = pnl;
      worstLabel = label;
    }
  }
  return {
    trades: opens.length,
    inUsd,
    currentValue,
    unrealised: currentValue - inUsd,
    realised: 0,
    wins,
    losses,
    best,
    worst,
    bestLabel,
    worstLabel,
  };
}

// --- The other 9 strategies (from /strategies, "More Strategies") ---
// No live rule is wired up for these today and no paper trade can be
// attributed to them (manual trades carry source "manual"), so the honest
// dashboard row is "Not tracked live yet" / "No trades yet" — never an
// invented win rate or return.

export type MoreStrategy = { id: string; name: string; note: string };

export const MORE_STRATEGIES: MoreStrategy[] = [
  { id: "scalping", name: "Scalping", note: "Very short trades, minutes — fees, noise and stress kill most scalpers. Deliberately not in the Top 3." },
  { id: "candles", name: "Candles / Price Action", note: "Reading candles and structure at levels — the skill underneath every strategy." },
  { id: "breakout", name: "Breakout", note: "Buy the break of a level with volume; strongest after 2–3 tests of the level." },
  { id: "mean-reversion", name: "Mean Reversion / Range", note: "Buy low, sell high inside a range — the range leg of Grid / Funding." },
  { id: "funding-oi", name: "Funding / OI / Liquidations — standalone", note: "Derivatives signals on their own: funding, open interest, liquidation levels." },
  { id: "dca-trend", name: "DCA + Trend Filter", note: "Regular buys, only when the trend filter agrees — a sizing framework, not an entry system." },
  { id: "arbitrage", name: "Arbitrage", note: "Price gaps between venues — tiny, fast, mostly for bots." },
  { id: "news", name: "News / Narrative Rotation", note: "Trade the story of the week — no entry/stop/size rule in the sources found." },
  { id: "whale", name: "Whale / Smart Money — standalone", note: "Whale-flow reading on its own: wallet → exchange = sell, exchange → wallet = hold." },
];
