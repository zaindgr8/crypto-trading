"use client";
import Link from "next/link";
import RequireAuth from "@/components/RequireAuth";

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

// The other 9 of the original 12. Nothing invented: every field comes from
// crypto-trading-plan.md, crypto-strategy-bible.md, crypto-trading-resources.md
// or youtube-channels-learning.md. Where a source states no figure, it says so.
const MORE_STRATEGIES = [
  {
    n: "4",
    name: "Scalping",
    tag: "Deliberately NOT in the Top 3",
    coins: "Not stated — plan applies the top-10 market-cap universe to Top 1/2",
    timeframe: "1m / 5m (Bible Part 4 also lists 15m for scalps)",
    hold: "Minutes — not stated precisely",
    rr: "Not stated",
    win: "Not stated",
    how: [
      "Many small trades on 1-minute / 5-minute charts (Bible Video 14 uses 1-min / 5-min for its candle rules).",
      "Bible Part 4: swing uses daily/weekly/4H; scalp uses 1/5/15-min — different timeframe split, same MA-crossover / RSI / Bollinger entry ideas.",
      "No scalping-specific entry, stop or target is stated anywhere in the plan or Bible.",
    ],
    why: "Not stated as a winning case anywhere in our sources. The plan lists it only to reject it.",
    risk: "Highest effort, lowest assurance — fees, noise and stress kill most scalpers (plan). Pure scalping is the plan's explicit 'what we are NOT leading with'.",
    warning: true,
  },
  {
    n: "5",
    name: "Candles / Price Action",
    tag: "Confirmation layer, not a standalone system",
    coins: "Not stated as its own universe — Bible applies the patterns to BTC/ETH/SOL in Top 1/2 backtests",
    timeframe: "≥1H preferred (Bible Video 23); Bible Videos 14/20 use 1-min/5-min for day trading — test on 1H/4H for crypto, not 1-min",
    hold: "Not stated",
    rr: "2:1 in the Video 23 worked framework (2× stop distance); no R:R stated for the other pattern videos",
    win: "Not stated",
    how: [
      "Six patterns only, per Bible Video 23 (Data Trader): engulfing, pin bar, 3-bar continuation, 3-bar reversal, breakout candle, shrinking candles — pattern + key level, never pattern alone.",
      "Hammer: small body at top, lower wick ~2–3× body, at the bottom of a downtrend / at support; enter on the next candle (Bible Video 16). Shooting star is the mirror at the top.",
      "Bull flag (Bible Video 20, Ross Cameron): pole + 1–3 small red pullback candles retracing ≤50% of the pole; 1st/2nd flags only; entry on the first candle to a new high. VWAP dip-buy / fade and 9 EMA starter with stop at the 20 EMA.",
      "Stops are always wick/low/high-based, never arbitrary (Video 23): engulfing stop at the candle wick, pin-bar stop at the wick bottom/top, breakout-candle stop at the breakout open.",
    ],
    why: "A candle is open/high/low/close — its shape says who won that period (Bible Video 14, Ross Cameron, FULL transcript). Engulfing + pin bar at support/resistance are the confirmation Top 2 needs after a sweep.",
    risk: "Patterns mid-range mean nothing — context is king (Video 16). Morning/evening star and engulfing need gaps, which 24/7 crypto rarely produces — expect them to be rare/weak on crypto (Bible Video 14). No stop, target or R:R is stated for Videos 16/19/20 except where noted above.",
  },
  {
    n: "6",
    name: "Breakout",
    tag: "Break the level, then prove it",
    coins: "BTC/ETH/SOL in the Top 1/2 backtests; Bible Video 5 ATH example is hype/viral coins",
    timeframe: "Daily (Bible Videos 5, 18); 1H/4H for Top 2-style entries",
    hold: "Not stated",
    rr: "Not stated — Bible Video 22 prefers 2:1 for its squeeze → pullback → first-candle-to-new-high setup",
    win: "Not stated",
    how: [
      "Volatility-compression breakout (Bible Video 2): price compresses in a narrowing triangle/wedge — enter on breakout of the range, with volume confirmation.",
      "Breakout quality filter (Bible Video 18, Humbled Trader): strongest after the level has been tested at least 2–3 times.",
      "All-time-high breakout (Bible Video 5): daily close above the previous all-time high = price discovery, no overhead resistance; 15% trailing stop (at +15% move stop to breakeven; at +30% lock in +15%).",
      "Flat-top breakout (Bible Video 20): price hugging just under the highs, then one big green candle through.",
    ],
    why: "A prolonged ranging/choppy phase often precedes a significant breakout (Bible Video 2) — and a breakout after repeated tests has built-up stops above resistance to fuel the move (Bible Video 18).",
    risk: "False breakouts are the failure mode — Top 1's filter is no trade if ADX is under 20. A wick pierce without a body close is a liquidity sweep, not a break (Bible Video 17, Brad Goh). The 15% ATH trail is far wider than Top 1's swing-low trail. Bible Video 5's leverage suggestion is rejected — no leverage in v1.",
  },
  {
    n: "7",
    name: "Mean Reversion / Range",
    tag: "Buy the low band, sell the high band — in a range only",
    coins: "BTC/ETH (Bible Videos 3–5); not stated as a coin list of its own",
    timeframe: "Not stated (Bible Video 3); daily trend + hourly entry in Video 5",
    hold: "Not stated",
    rr: "Not stated — Bible Video 5.1 targets ~1–3% per trade to the upper band",
    win: "Not stated",
    how: [
      "Bollinger Band ride (Bible Video 3): use moving averages to determine trend first; enter long when price comes down to the lower Bollinger Band, ride up to the upper band. Bands 10 and 15 periods as shown in the video.",
      "Bollinger entry (Bible Video 4): enter when price touches the lower band and a green candle forms; exit at the upper band.",
      "RSI mean reversion (Bible Video 4): enter when RSI drops below 30 and rebounds; exit when RSI goes above 70 (period not stated).",
      "Regime-gated RSI (CoinBureau, youtube-channels-learning.md): in ranges only, daily RSI 30–40 near support = buy, 60–70+ near resistance = exit, with Bollinger outer bands.",
    ],
    why: "In a range, price oscillates between the bands — the lower band is the cheap edge and the upper band is the expensive edge. This is the range-trading half of Top 3's grid logic, without the grid bot.",
    risk: "Buying the lower band without the moving-average trend filter is counter-trend vs Top 1 (Bible Video 3). RSI <30 entries rarely trigger in strong uptrends. Bible Video 5.1 gives an entry/target with no stop — it needs a stop defined (suggested: below the dip-candle low) before any test. Top 3's grid warning applies: a range break can produce drawdown larger than the range profits.",
  },
  {
    n: "8",
    name: "Funding / OI / Liquidations — standalone",
    tag: "Read the crowd, don't join it — distinct from Top 3",
    coins: "BTC/ETH (CoinGlass free heatmap is BTC/ETH only)",
    timeframe: "Not stated — derivatives data is read daily/continuously, not as a timed entry",
    hold: "Not stated",
    rr: "Not stated — this is a filter / crowd read, not a trade with a target",
    win: "Not stated",
    how: [
      "Funding baseline +0.01%/8h = neutral; crowded +0.05%/8h; above +0.10%/8h longs pay heavily (resources file; 0.05%/0.10% are prior-profile heuristics, NOT CoinGlass site-stated thresholds — backtest your own). Positive funding = longs pay shorts; negative = shorts pay longs; paid every 8h only if holding at the timestamp (TradingView channel).",
      "OI 2×2 (TradingView channel, FULL): price ↑ + OI ↑ = new money, trend confirmed; price ↑ + OI ↓ = weak/exhaustion; price ↓ + OI ↑ = new money behind the downtrend; price ↓ + OI ↓ = fading. Use aggregated OI across exchanges.",
      "Liquidations (TradingView channel, FULL): green buy-side = shorts closed by buying; red sell-side = longs closed by selling. A large one-directional cluster = the move running out of fuel. Negative funding + crowded shorts + high OI = squeeze fuel. Never a standalone signal — only with confluence.",
      "Liquidation Heatmap (CoinGlass, on-chain file): modelled price levels where leveraged positions would liquidate; yellow = dense clusters. Model 1 suits short timeframes, Model 3 suits weeks–months. A heatmap is a model, not real stop orders.",
    ],
    why: "Extreme funding means the market is heavily crowded in one direction and vulnerable to a sharp move the other way (TradingView funding video). This is the crowd gauge Top 1/2 use as a kill-switch input — here it stands alone as the read.",
    risk: "Top 3 uses funding to collect it (long spot + short perp, hedged). This standalone version does NOT hedge — fading a crowded market with no hedge and no stated stop is untested and has no R:R. Funding can be manipulated on low-liquidity assets — cross-reference multiple exchanges. Timing a squeeze is very hard (TradingView liquidations video).",
  },
  {
    n: "9",
    name: "DCA + Trend Filter",
    tag: "Accumulate on a schedule, only when the regime allows",
    coins: "BTC — Cowen's Risk Metric and Bull Market Support Band are BTC tools",
    timeframe: "Weekly / monthly / cycle — years, not intraday",
    hold: "Months to years",
    rr: "Not applicable — accumulation, no fixed R:R stated",
    win: "Not stated",
    how: [
      "Cowen Risk Metric 0–1 (resources file): DCA BTC when risk <0.5 — small amount at 0.40–0.45, more at 0.30–0.40, ~3× at 0.20–0.30, ~4× at 0.10–0.20, heavy at 0–0.10. Sell / DCA out when risk >0.5, progressively more at higher bands; sell two-thirds in the highest two bands. Exact % per band above 0.6: not stated.",
      "Bull Market Support Band = 20-week SMA + 21-week EMA. Above it = bull environment; below it = bear-market resistance band (resources file).",
      "Weekly 20-week MA system (Binance Academy, youtube-channels-learning.md, FULL): buy BTC at the first weekly close above the 20-week MA, sell at the first weekly close below; 5 signals since 2019.",
      "200-week MA = worst-case / catastrophic-drop support; 200-day MA held = bullish, repeated rejection = bearish (Cowen).",
    ],
    why: "Cowen's framework replaces Top 1's EMA 50/200 + ADX with a slower, cycle-scale filter — it buys low-risk extremes and distributes at high-risk extremes instead of chasing entries. Binance Academy's DCA guidance is the same idea at portfolio level.",
    risk: "The Risk Metric formula is proprietary — the 0–1 output is shown, exact inputs/weights not stated. The Oct-2026 bottom call is a dated forecast, not a verified outcome. No leverage, no fixed stop-loss %, no R:R stated — this is a position-sizing / DCA framework, not a trade-entry system (resources file).",
  },
  {
    n: "10",
    name: "Arbitrage",
    tag: "Collect the spread, not the direction — distinct from Top 3's grid half",
    coins: "BTC/ETH (funding-arbitrage examples); not stated as a coin list of its own",
    timeframe: "Continuous — funding settles every 8h",
    hold: "Not stated — hold through funding timestamps",
    rr: "Not applicable — income per settlement, not a trade target",
    win: "Not stated",
    how: [
      "Spot–perp basis trade (resources file): buy spot + short equal-size perp = delta-neutral; collect funding when positive. At +0.01%/8h, $10,000 notional earns ~$1/settlement, ~$3/day, ~10.95% APR gross.",
      "Cross-exchange variant: short the high-funding venue, long the low-funding venue — needs no spot, but each leg can liquidate separately.",
      "CoinGlass funding-arbitrage page (on-chain file): pairs ranked by APR, which tracks the net funding rate at current rates. APR is gross, not net — TradeMate must subtract fees and funding-settlement costs itself.",
    ],
    why: "Funding is a fee longs pay shorts to keep perps near spot — when it is strongly positive, the hedged collector is paid every 8 hours without betting on direction (TradingView funding video).",
    risk: "Not risk-free — 'reduces risk, doesn't remove it' (TradingView). Funding can flip negative; the short leg can be liquidated; 4 fills of fees (~0.05% taker × 4 = 0.20%) eat ~7 days of income at +0.01%/8h; one worked example: 0.01%/8h on $75k needs 12.7 days just to break even on $285 round-trip costs; net over 30 days is roughly half the headline APR or less. Funding arbitrage normally needs perps — that conflicts with no-leverage v1, so treat it as paper / observation only in v1 (on-chain file). Top 3's 1–3%/month target is our own unproven assumption; one single-author source reports 0.5–3%/month for grids — UNTESTED, not a study.",
  },
  {
    n: "11",
    name: "News / Narrative Rotation",
    tag: "Follow the story — the plan says don't lead with it",
    coins: "BTC → ETH → small alts (CoinBureau rotation); not stated as a fixed list",
    timeframe: "Event-driven — days to months around catalysts",
    hold: "Not stated",
    rr: "Not stated",
    win: "Not stated",
    how: [
      "Rotation (CoinBureau, youtube-channels-learning.md, FULL): accumulate BTC first, rotate BTC → ETH → small alts; ETH gaining vs BTC is the trigger; small alts take some profit at ~10× market cap.",
      "Event-driven macro scenarios (Alex Krüger, resources file): frame trades as scenarios around a catalyst date — e.g. Liberation Day, 2 Apr 2025: soft → markets rally fast; halfway → stops of longs and shorts taken out; all-out → markets crash another 10–15%, fast. De-risk ahead of catalysts.",
      "Regime read (CoinBureau): BTC dominance + total market cap define the regime — dominance down + total up = altseason; both down = stay away.",
      "Narrative capture (Justin Sun playbook, richest-holders file — not a trading rule): capture a narrative early and execute fast; treat as a story to verify with volume, not a signal.",
    ],
    why: "Capital rotates in a sequence — BTC first, then ETH, then alts — and macro events move all risk assets at once, so the event calendar is the trade (Krüger).",
    risk: "News-only trading is too fast, too noisy, impossible to automate reliably (plan — 'what we are NOT leading with'). Krüger states no entry/stop/size rule at all in the sources found — his edge is macro judgement around specific event dates, not a formula. The lowest-price / smallest-cap altcoin method (CoinBureau) directly conflicts with the top-10 universe rule and is NOT adopted. Dominance has no sourced 'rotate now' threshold — not stated.",
  },
  {
    n: "12",
    name: "Whale / Smart Money — standalone",
    tag: "Follow the wallets, without the trend filter — distinct from Top 1",
    coins: "BTC (Arkham/CryptoQuant) and ETH/SOL (Nansen Smart Money)",
    timeframe: "Not stated — wallet flows are read daily/weekly, not as a timed entry",
    hold: "Not stated",
    rr: "Not stated — this is a flow read, not a trade with a target",
    win: "Not stated",
    how: [
      "Transfer-direction table (CoinBureau, books file, FULL): wallet → exchange = sell; exchange → wallet = hold; stablecoins reversed; wallet → wallet OTC = ignore. Judge size against ±2% market depth, not Whale Alert's arbitrary $1M threshold. Dozens of transfers to exchanges in tandem = real distribution.",
      "Smart Money Netflow (Nansen, on-chain file): net USD bought minus sold by wallets with a verified profitable track record — skill, not wallet size — per token, 1h/24h/7d/30d. A whale is defined by wallet size; Smart Money is defined by wallet performance.",
      "Exchange flows (Arkham, on-chain file): exchange hot-wallet inflows/outflows and large-holder transfers; labels are inference, not fact — use Verified labels only (≥98%), never Predicted (≥80%) for a kill-switch.",
      "Whale definitions cited (resources file): wallet holding 1,000+ BTC or 10,000+ ETH; Arkham alert example threshold $100,000+ per transfer (illustrative filter, not a signal).",
    ],
    why: "Whale-wallet transfers to centralised exchanges frequently precede heavy sell-offs (Bible Video 9), and Smart Money net buying is the purest form of Top 1's whale leg — wallets that have won repeatedly, not just big wallets.",
    risk: "Top 1 pairs whale flow WITH trend (price > EMA 50 > EMA 200, ADX > 25). This standalone version drops the trend filter — following flows alone, with no entry, stop or R:R stated anywhere in the sources. Most large transfers are noise (internal moves, custody reshuffles, OTC). A single transfer proves nothing; only sustained flow across multiple large wallets, vs a 30-day baseline, means anything (resources file). A single-day exchange-inflow spike is close to useless on its own (CryptoQuant data: 56% up after 30 days, median +0.9%).",
  },
];

const SKILLS = [
  {
    name: "1. Support & Resistance",
    line: "Zones, not prices; breakout = candle close beyond + retest-hold.",
    master: "Mark zones from prior highs/lows and round numbers; a broken resistance becomes support (and vice versa) — trade the retest, not the break itself. Source: resources file, Skill 1; Bible Video 2.",
  },
  {
    name: "2. Liquidity Sweeps",
    line: "Trade beyond a swing + close back inside = sweep; entry is the reclaim, never the sweep itself.",
    master: "Mark pools at swing highs/lows, equal highs/lows and prior day/week extremes; wait for the sweep + reclaim, confirm with CHoCH/BOS, enter at the order block or FVG, stop beyond the sweep extreme, target the opposite pool. Source: resources file, Skill 2.",
  },
  {
    name: "3. Market Structure (BOS / CHoCH)",
    line: "HH/HL = uptrend; BOS = continuation, CHoCH = first warning, never chase a BOS.",
    master: "Map break of structure left to right; a valid BOS needs a candle body close beyond the level — a wick pierce is a sweep, not a break. Trade from strong structure and target weak structure. Source: resources file, Skill 3; Bible Video 17 (Brad Goh, FULL).",
  },
  {
    name: "4. Indicators",
    line: "RSI(14), MACD(12,26,9), EMA 50/200, ADX(14), ATR(14), VWAP daily — one per job.",
    master: "One indicator per job, never stacked lookalikes: EMA/ADX for trend, RSI for momentum extremes, MACD for divergence, ATR for stop distance and volatility, VWAP for intraday regime. RSI overbought/oversold thresholds were NOT stated in Bible Video 3 — do not assume 70/30. Source: resources file, Skill 4; Bible Videos 3–4.",
  },
  {
    name: "5. Liquidity & Order Flow",
    line: "OI + price four-way table; funding baseline +0.01%/8h, crowded +0.05%/8h; whale ratio.",
    master: "Read OI with price (↑↑ new longs, ↓↑ new shorts, ↑↓ rally lacks conviction, ↓↓ unwinding), funding vs its own 30-day percentile, and whale ratio (top-10 inflow ÷ total inflow; median 0.19, >0.35 + held inflow = bearish tendency). Source: resources file, Skill 5.",
  },
  {
    name: "6. Risk Management",
    line: "Size = (account × risk%) ÷ stop distance; risk 0.5–1% (sourced), R:R ≥ 1:2, daily loss cap 3–5%.",
    master: "Stop = invalidation level, always a market stop, never a fixed %. CryptoCred baseline is 3%, stepping down to 1–2% after 2–3 rule-following losses; the house rule starts at 1% — the sourced default is 0.5–1% / 2% max, so the house 1–3% sits above it and needs Zain's confirmation before live use. Try the calculator on the Signals page. Source: resources file, Skill 6; CryptoCred Risk Management (FULL).",
  },
];

const TECHNIQUES = [
  {
    name: "a) Liquidity hunting",
    text: "Mark pools (swing highs/lows, equal highs/lows, prior day/week extremes), wait for the sweep + reclaim, confirm with CHoCH/BOS, enter at the order block or FVG, stop beyond the sweep extreme, target the opposite pool. One cited SMC backtest (s4u.pro, H4/D1, 34 markets, 2024–2026) reports 369 trades, +56.2R, profit factor 1.27, drawdown −27.2R — that is one site's own backtest, not independent verification. UNTESTED for crypto.",
  },
  {
    name: "b) Funding-rate analysis",
    text: "Funding percentile vs its own 30-day history; +0.05%/8h = crowded longs; negative funding = shorts pay longs (squeeze risk when crowded). No 'extreme funding' threshold is given in the TradingView funding video — fit it from data.",
  },
  {
    name: "c) OI divergence",
    text: "Four-way table: price↑ OI↑ new longs; price↓ OI↑ new shorts; price↑ OI↓ rally lacks conviction / often precedes reversals; price↓ OI↓ long unwinding. OI is context, never a direct signal.",
  },
  {
    name: "d) Whale tracking",
    text: "Exchange inflows = potential sell pressure; outflows = accumulation — but only vs a 30-day baseline and only when sustained across multiple large wallets. Most large transfers are noise (internal moves, custody reshuffles, OTC). A single transfer proves nothing.",
  },
  {
    name: "e) BTC dominance",
    text: "BTC.D = (BTC market cap ÷ total crypto market cap) × 100. Rising dominance = capital concentrating in BTC (risk-off); falling dominance + rising total market cap = classic altcoin-season signal; falling dominance while BTC falls harder than alts = nobody makes money. No sourced threshold for 'rotate now' — not stated.",
  },
  {
    name: "f) Volume confirmation",
    text: "Breakout candle volume above its recent average (20-period average cited; some use 30/50) + follow-through volume on the next 1–2 candles + a close beyond the level. A retest that holds on lighter volume is strong confirmation. Volume tilts odds, it does not decide — high-volume breakouts also fail.",
  },
  {
    name: "g) Multi-timeframe analysis",
    text: "Each timeframe has one job: HTF = bias + major zones; middle = pullback/setup; entry TF = exact entry + stop. Step down ~4–6× between timeframes (Daily→4H = 6×; 4H→1H = 4×). Use at least 2 but no more than 3 timeframes. Only take LTF triggers in the HTF direction; a 1H downtrend inside a Daily uptrend is a pullback.",
  },
  {
    name: "h) R:R planning",
    text: "Plan before entry: entry, stop (invalidation level), target (next opposing HTF zone), R:R computed from those two distances, size from (account × risk%) ÷ stop distance. Minimum 1:2; check the daily-loss cap before entering.",
  },
];

function StrategyCard({ s }: { s: (typeof STRATEGIES)[number] | (typeof MORE_STRATEGIES)[number] }) {
  return (
    <article className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 shadow-md shadow-black/30 transition-all hover:border-zinc-700">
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
      {"warning" in s && s.warning && (
        <p className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm font-semibold text-amber-200">
          Warning: scalping is deliberately NOT in the Top 3 — fees, noise and stress kill most scalpers. Highest effort, lowest assurance.
        </p>
      )}
    </article>
  );
}

function StrategiesPageInner() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-3xl font-black text-white">Strategies</h1>
      <p className="mt-1 max-w-3xl text-zinc-400">
        The Top 3 approaches TradeMate is built on — chosen for win probability, risk/reward, and surviving crypto&apos;s
        24/7 volatility. Scalping is deliberately not in the Top 3: fees, noise and stress kill most scalpers.
      </p>
      <p className="mt-2 max-w-3xl text-sm text-zinc-500">
        All 12 original strategies are on this page. The Top 3 stay prominent below; the other 9 are in the
        &ldquo;More Strategies&rdquo; section underneath. Every rule is UNTESTED — nothing here has been backtested
        yet, and nothing is financial advice. Where a source states no figure, the card says &ldquo;not stated&rdquo;.
      </p>

      <div className="mt-8 space-y-6">
        {STRATEGIES.map((s) => (
          <StrategyCard key={s.n} s={s} />
        ))}
      </div>

      <details className="mt-8 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 shadow-md shadow-black/30">
        <summary className="cursor-pointer text-xl font-bold text-white">
          More Strategies — the other 9 of the original 12
          <span className="mt-1 block text-sm font-normal text-zinc-400">
            Same card format. Click to expand. Nothing invented — where the plan or Bible states no figure, the card says &ldquo;not stated&rdquo;.
          </span>
        </summary>
        <div className="mt-6 space-y-6">
          {MORE_STRATEGIES.map((s) => (
            <StrategyCard key={s.n} s={s} />
          ))}
        </div>
      </details>

      <section className="mt-8 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 shadow-md shadow-black/30">
        <h2 className="text-xl font-bold text-white">Six Core Skills — master these first</h2>
        <p className="mt-1 text-sm text-zinc-400">
          From the resources file (crypto-trading-resources.md, core curriculum). These six skills underpin all 12
          strategies — a strategy without them is a guess.
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {SKILLS.map((s) => (
            <div key={s.name} className="rounded-xl bg-zinc-950 p-4">
              <h3 className="font-bold text-white">{s.name}</h3>
              <p className="mt-1 text-sm text-emerald-300">{s.line}</p>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">{s.master}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 shadow-md shadow-black/30">
        <h2 className="text-xl font-bold text-white">8 Techniques / Edges</h2>
        <div className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm leading-relaxed text-amber-200">
          <p className="font-bold">These are NOT secret hacks that guarantee profits.</p>
          <p className="mt-1">
            Every technique below is a filter or a confirmation layer from the resources file — each one can veto a
            trade, none of them predicts price, and every one of them is UNTESTED on our coins and timeframes until it
            passes the backtest gate (≥20 trades). Anyone selling these as guaranteed edges is selling something else.
          </p>
        </div>
        <div className="mt-4 space-y-3">
          {TECHNIQUES.map((t) => (
            <div key={t.name} className="rounded-xl bg-zinc-950 p-4">
              <h3 className="font-bold text-white">{t.name}</h3>
              <p className="mt-1 text-sm leading-relaxed text-zinc-300">{t.text}</p>
            </div>
          ))}
        </div>
      </section>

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
          <Link href="/learn" className="rounded-xl border border-zinc-700 bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white transition-all hover:bg-zinc-800">Learn the system →</Link>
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

export default function StrategiesPage() {
  return (
    <RequireAuth>
      <StrategiesPageInner />
    </RequireAuth>
  );
}
