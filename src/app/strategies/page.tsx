import Link from "next/link";

const STRATEGIES = [
  {
    n: "1",
    name: "Trend + Whale Confirmation",
    tag: "The core money-maker",
    coins: "BTC, ETH, SOL",
    timeframe: "4H / Daily",
    hold: "Days to weeks",
    rr: "1:2 to 1:4",
    win: "45–55% is enough to be very profitable",
    how: [
      "Trend filter: price above EMA 50 and EMA 200, ADX above 25, higher highs and higher lows.",
      "Whale confirmation: exchange outflows rising, large wallets accumulating, no big inflow spike to exchanges.",
      "Entry: pullback to EMA 21/50, or breakout + retest, with a bullish candle (engulfing / pin bar) and a volume spike.",
      "Exit: trail the stop below the last swing low, or exit on a trend flip (EMA cross down / whale distribution).",
    ],
    why: "Captures the big 20–50% moves. One good trend trade pays for five small losses. Highest assurance because we only trade with the trend and with smart money, never against them.",
    risk: "Chop and false breakouts. Filter: no trade if ADX is under 20 or the market is ranging.",
  },
  {
    n: "2",
    name: "Liquidity Sweep + Smart Money Reversal (SMC)",
    tag: "The high R:R sniper",
    coins: "BTC, ETH",
    timeframe: "1H / 4H",
    hold: "Hours to 2–3 days",
    rr: "1:3 to 1:5",
    win: "35–45% is enough",
    how: [
      "Price sweeps liquidity below support or above resistance — taking out stops and grabbing a liquidation cluster.",
      "Then it reclaims the level and forms a Fair Value Gap / Order Block, with bullish or bearish candle confirmation.",
      "Entry: on the reclaim and the FVG tap. Stop: just below the sweep low. Target: the next liquidity pool, 1:3 minimum.",
    ],
    why: "Crypto is built for liquidation hunting — this is where the big fishes trap retail. Entry is precise, the stop is tiny, the reward is large. This is the highest R:R strategy we have.",
    risk: "Needs strict rules — a sweep without a reclaim is never a trade. Needs a volume and funding check to avoid catching a falling knife.",
  },
  {
    n: "3",
    name: "Funding Arbitrage + Grid in Range",
    tag: "The most assured / most consistent",
    coins: "BTC, ETH",
    timeframe: "Continuous",
    hold: "Ongoing in range",
    rr: "Steady 1–3% / month in range (simulated)",
    win: "High frequency, small wins",
    how: [
      "Funding arbitrage (market-neutral): long spot, short perp when funding is very positive — collect funding every 8 hours while hedged. No direction bet.",
      "Grid: in a defined range, buy low and sell high automatically — for example BTC $88k–$98k, small orders every $500.",
    ],
    why: "Makes money when strategies 1 and 2 lose — in sideways chop, which is 60–70% of crypto time. Lowest drawdown, most consistent income. This is the assurance leg.",
    risk: "A grid dies in a strong trend breakout — it needs a trend filter to pause. Funding arbitrage needs low fees and capital efficiency.",
  },
];

export default function StrategiesPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-3xl font-black text-white">Strategies</h1>
      <p className="mt-1 max-w-3xl text-zinc-400">
        The Top 3 approaches TradeMate is built on — chosen for win probability, risk/reward, and surviving crypto&apos;s
        24/7 volatility. Scalping is deliberately not in the Top 3: fees, noise and stress kill most scalpers.
      </p>

      <div className="mt-8 space-y-6">
        {STRATEGIES.map((s) => (
          <article key={s.n} className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 shadow-md shadow-black/30 transition-all hover:border-zinc-700">
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-lg font-black text-zinc-950">{s.n}</span>
              <h2 className="text-xl font-bold text-white">{s.name}</h2>
              <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-300">{s.tag}</span>
            </div>
            <div className="mt-4 grid gap-2 text-sm sm:grid-cols-5">
              <p><span className="text-zinc-500">Best for:</span> <b className="text-zinc-200">{s.coins}</b></p>
              <p><span className="text-zinc-500">Timeframe:</span> <b className="text-zinc-200">{s.timeframe}</b></p>
              <p><span className="text-zinc-500">Hold:</span> <b className="text-zinc-200">{s.hold}</b></p>
              <p><span className="text-zinc-500">Target R:R:</span> <b className="text-zinc-200">{s.rr}</b></p>
              <p><span className="text-zinc-500">Win rate:</span> <b className="text-zinc-200">{s.win}</b></p>
            </div>
            <h3 className="mt-5 font-bold text-white">How it works</h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-zinc-300">
              {s.how.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
            <p className="mt-4 text-sm leading-relaxed text-zinc-300"><b className="text-white">Why it wins:</b> {s.why}</p>
            <p className="mt-2 text-sm leading-relaxed text-zinc-300"><b className="text-white">Risk:</b> {s.risk}</p>
          </article>
        ))}
      </div>

      <section className="mt-8 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 shadow-md shadow-black/30 transition-all hover:border-zinc-700">
        <h2 className="text-xl font-bold text-white">What is paper trading?</h2>
        <p className="mt-3 text-sm leading-relaxed text-zinc-300">
          Paper trading is trading with virtual money on real live market data. You get $10,000 virtual USDT. Prices,
          candles, volume and funding are real from Binance. You place buys and sells, and TradeMate tracks P&amp;L, win
          rate, drawdown and fees exactly like real trading — but you lose $0.
        </p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-zinc-300">
          <li><b className="text-white">Why it matters:</b> it proves a strategy works before risking money, trains discipline without emotion, and lets us tune the bot — if a strategy loses in paper, we fix it, we don&apos;t lose real cash.</li>
          <li><b className="text-white">What it does not prove:</b> slippage in a real crash, exchange downtime, API lag — and your own emotions with real money. Paper is 80% of the test; live with tiny size is the last 20%.</li>
          <li><b className="text-white">Paper → live rule:</b> only go live after a strategy is profitable in paper for 30+ days, with max drawdown under 10%, and then start with small real size.</li>
        </ul>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link href="/analyser" className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-zinc-950 shadow-md shadow-emerald-500/25 transition-all hover:bg-emerald-400">Analyse a coin →</Link>
          <Link href="/paper" className="rounded-xl border border-zinc-700 bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white transition-all hover:bg-zinc-800">Try paper trading</Link>
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 shadow-md shadow-black/30 transition-all hover:border-zinc-700">
        <h2 className="text-xl font-bold text-white">What we are not leading with</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-zinc-300">
          <li><b className="text-white">Pure scalping (1m/5m):</b> highest effort, lowest assurance, fees kill it.</li>
          <li><b className="text-white">News-only trading:</b> too fast, too noisy, impossible to automate reliably.</li>
          <li><b className="text-white">High leverage:</b> banned in v1. Spot only to start — 2–3x only after paper proves it.</li>
        </ul>
      </section>
      <div className="h-8" />
    </div>
  );
}
