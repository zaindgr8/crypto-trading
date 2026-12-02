"use client";
import Link from "next/link";
import RequireAuth from "@/components/RequireAuth";

function Section({
  n,
  title,
  source,
  children,
}: {
  n: string;
  title: string;
  source: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 shadow-md shadow-black/30">
      <div className="flex flex-wrap items-baseline gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-lg font-black text-zinc-950">{n}</span>
        <h2 className="text-xl font-bold text-white">{title}</h2>
      </div>
      <p className="mt-1 text-xs font-semibold text-emerald-400">Source: {source}</p>
      <div className="mt-4 space-y-3 text-sm leading-relaxed text-zinc-300">{children}</div>
    </section>
  );
}

function Rule({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-2">
      <span className="text-emerald-400">▸</span>
      <span>{children}</span>
    </li>
  );
}

function LearnPageInner() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-3xl font-black text-white">Learn</h1>
      <p className="mt-1 max-w-3xl text-zinc-400">
        The learning hub — everything TradeMate has learnt so far, organised so you can revise from this page alone
        without rewatching anything.
      </p>
      <div className="mt-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm leading-relaxed text-amber-200 shadow-md shadow-black/30">
        <p className="font-bold">PAPER / EDUCATIONAL ONLY — NOT financial advice. Every rule on this page is UNTESTED.</p>
        <p className="mt-1">
          No rule here has been backtested or paper-traded by TradeMate yet. Nothing invented: where a source states no
          number, this page says &ldquo;not stated&rdquo;. A rule only becomes a live rule after ≥20 backtest trades
          and 30+ days of profitable paper trading with max drawdown under 10%. No leverage anywhere in v1.
        </p>
      </div>

      <div className="mt-6 grid gap-2 text-sm sm:grid-cols-3">
        <Link href="/strategies" className="rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 font-semibold text-white hover:bg-zinc-800">Top 3 + all 12 strategies →</Link>
        <Link href="/signals" className="rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 font-semibold text-white hover:bg-zinc-800">Signals (with risk calculator) →</Link>
        <Link href="/paper" className="rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 font-semibold text-white hover:bg-zinc-800">Paper trading ($10,000 virtual) →</Link>
      </div>

      <div className="mt-8 space-y-6">
        <Section
          n="1"
          title="Foundations — Bitcoin, Ethereum, custody & security, scarcity"
          source="books-and-channels-deep-learning.md — Mastering Bitcoin 3rd ed. (Antonopoulos & Harding) and Mastering Ethereum 2nd ed. (Antonopoulos & Wood); @aantonop videos"
        >
          <ul className="space-y-2">
            <Rule><b className="text-white">Keys are the asset; everything else is an IOU.</b> Private key = control; loss or theft = permanent, no recourse. Hot wallet &ldquo;perhaps &lt;5%&rdquo;, rest cold / multisig, seed on paper or metal, recovery tested, estate plan written. (Mastering Bitcoin Ch.13, read FULL.)</Rule>
            <Rule><b className="text-white">Test small, back up on paper, verify the contract — in that order.</b> &lt;$1 test transfer before large moves; 12-word mnemonic on paper, twice, never digital; contracts are immutable, execute exactly what is written, losses unrecoverable, exploits complete in seconds. (Mastering Ethereum.)</Rule>
            <Rule><b className="text-white">Finality is depth, fees are an auction.</b> ~6 confirmations is the book&apos;s heuristic (deeper for large amounts); fees are bids for scarce block space (sat/vbyte), estimation is never perfect, RBF/CPFP are the escape hatches, a unit mistake can overpay 1,000×.</Rule>
            <Rule><b className="text-white">Scarcity is mechanical, price is not promised.</b> &lt;21M cap, halvings every 210,000 blocks, ~99% issued by ~2035. The book leaves the deflation debate and any price effect explicitly unresolved — halvings are calendar supply events, never entry signals.</Rule>
            <Rule><b className="text-white">Every DeFi return is net of costs.</b> A quoted APY or a 1–3%/month target means nothing until gas, slippage, MEV, impermanent loss, oracle risk and wrapped-asset risk are subtracted.</Rule>
            <Rule><b className="text-white">The blockchain-vs-database test (Antonopoulos).</b> If you can replace &ldquo;blockchain&rdquo; with &ldquo;database&rdquo; and the sentence still works, it&apos;s a database. Antonopoulos explicitly never gives investment advice.</Rule>
            <Rule><b className="text-white">ETH is a usage asset, not just a scarce asset.</b> Value follows use of the world computer; PoW→PoS, L2s/ZK change issuance and finality — upgrades are regime risks, not buy signals.</Rule>
          </ul>
          <p className="text-zinc-500">Neither book contains entries, indicators, R:R or win rates — they operate one layer down (custody, settlement, cost). SOL, funding rates, ADX/EMA, SMC and grids appear in neither book.</p>
        </Section>

        <Section
          n="2"
          title="The Top 3 strategies"
          source="crypto-trading-plan.md + crypto-strategy-bible.md"
        >
          <ul className="space-y-2">
            <Rule><b className="text-white">Top 1 — Trend + Whale Confirmation.</b> BTC/ETH/SOL, 4H/Daily, hold days to weeks. Price &gt; EMA 50 &gt; EMA 200, ADX &gt; 25, entry on pullback to EMA 21/50 or breakout + retest with bullish candle + volume, trail stop below swing low. R:R 1:2–1:4, win rate 45–55% is enough. No trade if ADX &lt; 20.</Rule>
            <Rule><b className="text-white">Top 2 — Liquidity Sweep + SMC.</b> BTC/ETH, 1H/4H, hold hours to 2–3 days. Sweep below support / above resistance, reclaim + Fair Value Gap / Order Block + candle confirmation, stop just below sweep low, target next liquidity pool. R:R 1:3–1:5, win rate 35–45% is enough. A sweep without a reclaim is never a trade.</Rule>
            <Rule><b className="text-white">Top 3 — Funding Arbitrage + Grid in Range.</b> BTC/ETH sideways, continuous. Long spot + short perp when funding is very positive (collect every 8h, hedged); grid buys low / sells high in a range (e.g. BTC $88k–$98k, orders every $500). Target 1–3%/month — our own unproven assumption. Pause the grid on a trend breakout. Funding arbitrage normally needs perps, which conflicts with no-leverage v1 — treat as paper / observation only in v1.</Rule>
          </ul>
          <p><Link href="/strategies" className="font-semibold text-emerald-400 underline">Full cards with how-it-works, why-it-wins and risk →</Link> The other 9 of the original 12 are in &ldquo;More Strategies&rdquo; on the same page.</p>
        </Section>

        <Section
          n="3"
          title="Market Structure & Candles"
          source="crypto-strategy-bible.md Videos 14, 16–23 (Ross Cameron, Brad Goh, Humbled Trader, Wysetrade, Data Trader); youtube-channels-learning.md (TradingView Bar Replay)"
        >
          <ul className="space-y-2">
            <Rule><b className="text-white">BOS only on body close.</b> A valid break of structure needs a candle body closing beyond the level — a wick pierce is a liquidity sweep, not a break. Trading a wick break as a BOS gets you stopped out. (Video 17, Brad Goh, FULL.)</Rule>
            <Rule><b className="text-white">Trade strong → target weak.</b> In a downtrend highs are strong and lows are weak; in an uptrend lows are strong and highs are weak. A market shift = price taking out strong structure with a body close. (Video 17.)</Rule>
            <Rule><b className="text-white">Swing trading system (Video 18, Humbled Trader).</b> Daily charts; 200 SMA trend filter (above = bullish) + 8 EMA pullback entries; breakout after 2–3 tests of the level; sell in quarters, trail half along the 8 EMA; stop = daily close below the 8 EMA. No R:R or % risk stated.</Rule>
            <Rule><b className="text-white">6-pattern shortlist (Video 23, Data Trader).</b> Only six patterns have consistently made him profits: engulfing, pin bar, 3-bar continuation, 3-bar reversal, breakout candle, shrinking candles. Framework: higher timeframe first (≥1H) → key level → wait for re-interaction → candlestick confirmation → enter with a wick/low/high-based stop and a 2:1 take-profit (2× stop distance).</Rule>
            <Rule><b className="text-white">Bull flag ≤50% retrace (Video 20, Ross Cameron, FULL).</b> Pole + 1–3 small red pullback candles retracing ≤50% of the pole; 1st/2nd flags only; entry on the first candle to a new high. ABCD: a failed bull flag that pulls back a second time and breaks out stronger.</Rule>
            <Rule><b className="text-white">VWAP regime (Video 20).</b> Above VWAP = bulls in control, below = bears; it acts as support/resistance and a fade or dip-buy level. VWAP resets daily. Ross Cameron calls it his #1 indicator for day trading.</Rule>
            <Rule><b className="text-white">9/20 EMA pair (Video 20).</b> Price stair-steps up, returning to the 9 EMA — starter entry at the 9, stop at the 20. 200 MA is the daily-chart bull/bear line: do not take a trade right below it, resistance is too close.</Rule>
            <Rule><b className="text-white">Hammer / shooting star / engulfing (Videos 14, 16).</b> Hammer: small body at top, lower wick ~2–3× body, at the bottom of a downtrend / at support — enter on the next candle. Full-body engulfing at support/resistance is the confirmation Top 2 needs. Context is king — skip identical patterns mid-range.</Rule>
            <Rule><b className="text-white">Volume confirms.</b> High green volume on the push, light red volume on the pullback; high volume on red pullback candles makes the pattern suspect. (Video 20.)</Rule>
            <Rule><b className="text-white">Bar Replay validation (TradingView channel, FULL).</b> A live stop-flush + reclaim entry wins at a 50% win rate — validates Top 2&apos;s low-win-rate / high-R:R profile.</Rule>
          </ul>
          <p className="text-zinc-500">Morning/evening star and engulfing need gaps, which 24/7 crypto rarely produces — expect them to be rare/weak on crypto (Video 14). Brad Goh executes on 1-min/5-min forex charts; our Top 1/2 run on 1H/4H in crypto — his LTF execution needs its own crypto backtest.</p>
        </Section>

        <Section
          n="4"
          title="Psychology & Risk"
          source="crypto-strategy-bible.md Video 15 (Nav / PropFirmTrader, FULL, 43:19) + Video 6 (Mark Douglas summary) + crypto-trading-resources.md Skill 6 & CryptoCred Risk Management (FULL) + Binance Academy 1% rule"
        >
          <ul className="space-y-2">
            <Rule><b className="text-white">Identity, not willpower (Video 15).</b> Revenge trading, FOMO and breaking your own rules are not discipline problems — ~95% of actions come from the subconscious. Rebuild identity across four cornerstones (mindset, body, energy, action) and rehearse the ideal response by visualisation.</Rule>
            <Rule><b className="text-white">Daily 3-loss cap (Video 15).</b> After 3 losing trades in a day, stop trading and return the next day. This is a daily stop, not a per-trade risk rule — it sits alongside the 1% per-trade rule.</Rule>
            <Rule><b className="text-white">Emergency-brake breathing (Video 15).</b> When you notice tension, a tight chest or the urge to revenge-trade: pause, breathe 4 seconds in / 6 seconds out (or 6 in / 8 out), exhale longer than inhale, until calm — it keeps the prefrontal cortex online.</Rule>
            <Rule><b className="text-white">Position-size formula (CryptoCred, FULL).</b> Size = equity × risk% ÷ stop distance. Worked example: $50,000 account, 3% risk, 5% stop distance = 30,000 contracts. Stop = invalidation level, always a market stop, never a fixed %. R = reward ÷ risk; minimum win rate = 1 ÷ (1+R) — R=3 needs only a 25% win rate.</Rule>
            <Rule><b className="text-white">R:R ≥ 1:2, 1% default — with a flagged tension.</b> House rule: risk 1–3% per trade, starting at 1%. Sourced default is 0.5–1% (max 2%); CryptoCred&apos;s own baseline is 3%, stepping down to 1–2% after 2–3 rule-following losses. The house rule sits above the sourced default and needs Zain&apos;s explicit confirmation before live use. Binance Academy 1% rule: $10,000 account → max $100 loss/trade; stop 5% below entry → size = $100 ÷ 5% = $2,000.</Rule>
            <Rule><b className="text-white">Predefine + accept risk before every trade; keep a trading journal (Video 6).</b> If you can&apos;t accept losing the stated amount, skip the trade. Psychology = 80% is an untestable claim in the video — the testable parts are the risk definition and the journal.</Rule>
            <Rule><b className="text-white">Daily loss cap 3–5% (resources file).</b> Stop trading for the day when hit. Weekly loss limit 5–8%; max drawdown 10–15% triggers a full strategy review (one guide). Correlation counts — 3 similar trades = 3× the risk, not 1×.</Rule>
            <Rule><b className="text-white">The #1 leak (Video 15).</b> Cutting winners early (+$200–300 vs a $1,000 target) is exactly what breaks Top 1 (1:2–1:4) and Top 2 (1:3–1:5). &ldquo;I&apos;m good either way&rdquo; is the video&apos;s money reframe; revenge trading is the fastest way to lose everything (CryptoCred).</Rule>
          </ul>
          <p><Link href="/signals#risk-calculator" className="font-semibold text-emerald-400 underline">Try the risk calculator on the Signals page →</Link> Account size, risk %, entry, stop → position size in $, risk in $, R-multiples for TP1/TP2, daily-loss-cap note ($300 on $10k = 3%).</p>
        </Section>

        <Section
          n="5"
          title="On-chain & Whales — ranked top-10 signals + kill-switch flags"
          source="onchain-analytics-deep-learning.md (11 sites, 2 Dec 2026) + crypto-trading-resources.md (CoinGlass, Arkham, DefiLlama, CryptoQuant, Dune)"
        >
          <p className="text-zinc-400">Daily / weekly cycle-regime tools. They do <b className="text-white">not</b> give 1H/4H entries — use them only as a daily regime filter / kill-switch layer on top of Top 1 and Top 2, never as the entry trigger. WooBull and Checkonchain are Bitcoin-only; Glassnode Studio covers BTC, ETH, SOL and 1,500+ assets.</p>
          <ul className="space-y-2">
            <Rule><b className="text-white">1. Exchange Netflow (BTC)</b> — coins to exchanges minus coins from exchanges; rising inflows = sell-side pressure, sustained outflows = accumulation. (CryptoQuant, Glassnode, Arkham, Dune.)</Rule>
            <Rule><b className="text-white">2. MVRV + Realised Price / STH Cost Basis</b> — market cap ÷ Realised Cap; price vs what holders actually paid — the cost-basis map. (Glassnode, CryptoQuant, WooBull, Checkonchain.)</Rule>
            <Rule><b className="text-white">3. OI-Weighted Funding Rate</b> — 0.01%/8h = baseline; crowded longs pay heavily. (CoinGlass, CryptoQuant, Glassnode.)</Rule>
            <Rule><b className="text-white">4. Liquidation Heatmap clusters</b> — modelled price levels where leveraged positions would liquidate; yellow = dense clusters = the liquidity pools Top 2 trades into. (CoinGlass Models 1/2/3.)</Rule>
            <Rule><b className="text-white">5. ETF Netflow + ETF MVRV</b> — US spot ETF weekly netflow; ETF MVRV &lt;1.0 = average ETF holder at a loss. (Glassnode, CoinGlass, CryptoQuant.)</Rule>
            <Rule><b className="text-white">6. Smart Money Netflow (ETH/SOL)</b> — net buying/selling by wallets with a verified profitable track record — skill, not size. (Nansen.)</Rule>
            <Rule><b className="text-white">7. Stablecoin total supply 7d change</b> — rising = dry powder / fresh fiat entering; falling = redemptions / de-risking. (DefiLlama — free keyless API, $0.)</Rule>
            <Rule><b className="text-white">8. SOPR + NUPL</b> — SOPR &gt;1 = coins moved at a profit, &lt;1 = at a loss; NUPL &gt;0 = supply in net paper profit, &lt;0 = capitulation lows. (Glassnode, CryptoQuant, Checkonchain.)</Rule>
            <Rule><b className="text-white">9. Sell-Side Risk Ratio + STH Supply in Loss</b> — realised profit+loss ÷ Realised Cap; STH deep in loss = recent buyers trapped — sweep / capitulation context. (Checkonchain, Glassnode.)</Rule>
            <Rule><b className="text-white">10. Market Compass 0–100 + BTC Market Pulse band table</b> — daily regime composite (0 Risk-Off → 100 Risk-On); weekly band table normalises every indicator vs its own high/low band. (Glassnode Research, free.)</Rule>
          </ul>
          <p className="font-bold text-white">Kill-switch flags — all UNTESTED, manual checklist only, never code until each passes ≥20 backtest trades:</p>
          <ul className="space-y-2">
            <Rule>Exchange Netflow spiking positive (&gt;+5,000 BTC/day band) + Exchange Reserve rising — block new longs / halve size.</Rule>
            <Rule>Funding extreme (&gt;0.10%/8h heuristic; watch from &gt;0.05%) + OI rising into a liquidation cluster — do not enter a trend long into the cluster.</Rule>
            <Rule>Market Compass &lt;20 Risk-Off + Vector Caution/Capitulation + ETF MVRV &lt;1.0 + ETF outflows heaviest in months — regime-level block on all new longs.</Rule>
            <Rule>Weekly close below Realised Price (or below the edition&apos;s named floor band, e.g. $54K in Week 48) — block new longs.</Rule>
            <Rule>Smart Money net selling 24h + 7d (Nansen) on a coin you want to long — block or halve the paper trade.</Rule>
            <Rule>STH-MVRV &lt;1.0 + SOPR &lt;1 sustained + ETF MVRV &lt;1.0 — pause Trend+Whale longs.</Rule>
            <Rule>Sell-Side Risk spiking + STH Supply in Loss rising — block new Trend+Whale longs; reduce to 1% risk.</Rule>
            <Rule>Whale Ratio &gt;0.7 + SOPR &gt;1.10 (heavy profit-taking) — block Top 1 entries; distribution regime.</Rule>
            <Rule>NVTS &gt;150 + price well above NVT Price / near Top Cap — block new longs, tighten to 1% risk only.</Rule>
            <Rule>Stablecoin supply falling 7d + DeFi TVL falling 7d together — halve paper-trade size, no new Top 1 entries.</Rule>
            <Rule>24h liquidations spiking + OI collapsing (deleveraging cascade) — block new Top 1/Top 2 entries until liquidations normalise.</Rule>
            <Rule>Large token unlock inside your holding window (unlock $ large relative to daily volume/market cap) — block/delay the entry until after the unlock.</Rule>
            <Rule>Counterparty Risk Score HIGH/SEVERE (≥60, Verified labels only) — block any copy / interaction, compliance only.</Rule>
            <Rule>HODLer Net Position Change deeply negative (LTH distributing) + BCDD flagging — no dip-buying on Sweep longs.</Rule>
          </ul>
          <p className="text-zinc-500">Stand-aside flags (not buy, not short): Pulse showing OI below low band + funding below low band + skew above high band + realised losses at capitulation levels = leverage flushed — do not short into it, and do not buy until Pulse shows funding/OI stabilising. Cheapest live route: DefiLlama free API first ($0), Glassnode Research free weekly, CoinGlass/Arkham/CryptoQuant web manual — pay nothing until the paper account has 30 days of history. Do NOT buy in v1: Glassnode Pro $584/mo, CryptoQuant Pro $99/mo, DefiLlama API $300/mo, CoinGlass Pro $699/mo, Arkham Enterprise $1,500/mo.</p>
        </Section>

        <Section
          n="6"
          title="Macro & Cycles"
          source="crypto-trading-resources.md Part 1 (Hayes, Cowen, DonAlt, Krüger) + books-and-channels-deep-learning.md (Cowen, DataDash, Pal)"
        >
          <ul className="space-y-2">
            <Rule><b className="text-white">Hayes — fiat liquidity (Crypto Trader Digest).</b> BTC follows the quantity of fiat printed: Fed balance sheet / QE vs QT, Treasury issuance and buybacks, TGA drain/refill, bank credit, BOJ / yen carry, Chinese lending. Fed RMP $40bn/month in T-bill purchases (Dec 2025 programme). No fixed entry/stop/size rule stated. His price forecasts ($250k by late 2025, then $1m by 2028) have not all been met — do not treat as a system.</Rule>
            <Rule><b className="text-white">Cowen — BMSB + Risk Metric (Into The Cryptoverse).</b> Bull Market Support Band = 20-week SMA + 21-week EMA; weekly close above = bull regime, below = bear-market resistance. Risk Metric 0–1: DCA under 0.5 (see DCA strategy), sell over 0.5. 200-week MA = worst-case support. Cycle predicts when price likely bottoms, not the price level. The proprietary Risk Metric formula is not fully disclosed.</Rule>
            <Rule><b className="text-white">DonAlt — bias flip (@DonAlt, Technical Roundup).</b> Weekly/monthly closes above/below a stated level = bias flip; patience as risk control. Levels are date-specific and redrawn each market (e.g. BTC $70k weekly, $93.5k monthly, $120k resistance in 2025–26) — historical, not a reusable rulebook. No % risk, no position-size formula, no fixed R:R stated.</Rule>
            <Rule><b className="text-white">Krüger — event-driven macro (@krugermacro).</b> Scenarios around catalyst dates (Fed/data/tariffs): soft / halfway / all-out paths. RMP→QE triggers: (A) duration shift — Fed starts buying bonds/MBS, or (B) quantity shift — Fed keeps buying $40bn/mo while TGA demand stops growing. No entry/stop/size rule at all in the sources found.</Rule>
            <Rule><b className="text-white">Cycle models break (books file).</b> S2F and lengthening-cycles both broke in 2021/22 — never hard-code any cycle model as a veto; use them as regime context only. Maturing-BTC tension (DataDash, Nov 2025): BTC flat since Dec 2024 — Top 1&apos;s 20–50% moves must be re-proven on 2022–2025 data, not 2017–2021.</Rule>
            <Rule><b className="text-white">Bottoms and tops are confluence, not one indicator.</b> Bottom: MVRV Z &lt; 0 AND on-chain risk &lt; 0.10 (Cowen); realised price ~$54K / balance price ~$37.3K as floors (Nov 2026 levels — re-check live). Top: blow-off trio — price far above 7-day EMA + outside upper Bollinger + RSI overbought (~82 in the example); BTC dominance falling to a new all-time low = alt-top window ~1–2 weeks; take partial profits on local tops. (CoinBureau, FULL.)</Rule>
          </ul>
        </Section>

        <Section
          n="7"
          title="People to learn from"
          source="crypto-trading-resources.md Part 1 — the five people in Zain's screenshots"
        >
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm leading-relaxed text-amber-200">
            <p className="font-bold">Warning: these five are people worth learning from — NOT the five highest verified trading profits.</p>
            <p className="mt-1">No audited, verified track record was found for any of the five. Do not present them as that. The warning comes from the resources file itself.</p>
          </div>
          <ul className="space-y-2">
            <Rule><b className="text-white">Arthur Hayes</b> — co-founder BitMEX, CIO Maelstrom. Fiat-liquidity macro: BTC follows the quantity of fiat printed. Best own sources: &ldquo;Love Language&rdquo;, &ldquo;Reality Test&rdquo;, &ldquo;Woomph&rdquo; (cryptohayes.substack.com). What is NOT copyable: family-office capital, multi-year holding power, Maelstrom deal flow.</Rule>
            <Rule><b className="text-white">Benjamin Cowen</b> — Into The Cryptoverse, PhD quant. Cycle-scale quant: Risk Metric 0–1 DCA bands + Bull Market Support Band (20W SMA + 21W EMA). Best own sources: &ldquo;Bitcoin Risk Metric&rdquo;, &ldquo;Bitcoin Bull Market Support Band&rdquo; (YouTube @benjaminjcowen).</Rule>
            <Rule><b className="text-white">CryptoCred</b> — technical-analysis educator, @CryptoCred. Price-action building blocks: horizontal S/R + Fib, stop = invalidation, 3% baseline risk, size = (equity × risk%) ÷ stop distance. Best own sources: Technical Analysis Series (YouTube) + 47-page Study Guide. He explicitly says he is not teaching a system, and not strictly teaching how he personally trades.</Rule>
            <Rule><b className="text-white">DonAlt</b> — pseudonymous chart trader, @DonAlt. Weekly/monthly closes above/below a stated level = bias flip; patience as risk control. Best own sources: Technical Roundup (YouTube, weekly Fridays, with CryptoCred). No audited track record.</Rule>
            <Rule><b className="text-white">Alex Krüger</b> — economist / macro trader, @krugermacro. Event-driven macro scenarios (Fed/data/tariffs) + RMP→QE triggers; de-risk ahead of catalysts. Best own sources: &ldquo;The Mechanics of the Fed&apos;s RMP Program&rdquo; (krugermacro.substack.com).</Rule>
            <Rule><b className="text-white">Andreas Antonopoulos</b> — author, @aantonop. Foundations, not trading: blockchain-vs-database test, money as language, Bitcoin as exit from the banking cartel. Top video ~1.2M views (&ldquo;Introduction to Bitcoin&rdquo;). He explicitly never gives investment advice. (books-and-channels-deep-learning.md.)</Rule>
          </ul>
        </Section>

        <Section
          n="8"
          title="Verified traders — what the records actually prove"
          source="crypto-trading-resources.md Part 3 — TradingGrader, ProvePnL, Trade Replayer, Arena, X-Trades (researched 2 Dec 2026)"
        >
          <ul className="space-y-2">
            <Rule><b className="text-white">Paul Wei — the strongest long-term record in the set.</b> 1.84 → 99.5 BTC over six years (2020–2026), net +97.7 BTC, 1,401 trades, 62.0% win. Best-10 trades are only 22% of gains (still +34.7 BTC without them); fees and funding included; every losing trade published. Drawdown: not stated on Trade Replayer — do not assume it was small (biggest single loss −15.7 BTC, 28 days held). Source: trade-replayer.com/traders/paul-wei/.</Rule>
            <Rule><b className="text-white">bit Langlang — the best asymmetry record.</b> 956 → 4.81M USDT in just over two years, net +4.81M USDT, 4,795 trades. Wins only 36.8% of the time but avg win is 3.45× avg loss — and still +1.63M USDT without his best 10 trades. Directly refutes &ldquo;high win rate = good trader&rdquo;. Drawdown: not stated.</Rule>
            <Rule><b className="text-white">James Wynn — the anti-pick.</b> Biggest wins are real and verified fill-by-fill (+$25.2M PEPE, +$16.9M BTC) but net is −$15.6M over 178 trades, best 10 trades are 97.2% of all profit, and a single BTC long lost −$37.4M. The most instructive cautionary record, not a trader to copy. Source: trade-replayer.com/traders/james-wynn/.</Rule>
            <Rule><b className="text-white">Win rate is the most misleading number in trading.</b> bit Langlang wins 36.8% and is +4.81M USDT; Machi Big Brother wins 61.9% and is −$71.2M; X-Trades&apos; Online Trading Signals wins 64% and averages −1.69%/trade. Judge by R-multiples, drawdown and concentration (best-10 share of profit), never by win rate alone.</Rule>
            <Rule><b className="text-white">The best traders use the least leverage.</b> TradingGrader Legend tier: 3.2× median leverage, 7% median worst drop; Bronze: 6.2×, 56%. This validates TradeMate&apos;s &ldquo;no leverage v1&rdquo; from real data, not just caution. TradingGrader grades are 90-day only (minimum 30 days, ~$1,000 balance) — no 6–12-month return is published.</Rule>
            <Rule><b className="text-white">Most public &ldquo;traders&rdquo; lose.</b> X-Trades: 33 of 50 ranked traders lost money in the last 3 months, before fees. Verification is a product, not a screenshot: TradingGrader (TWR, fees included), ProvePnL (PnL Score 0–100; &ldquo;fees, slippage and timing are not in this&rdquo;), Trade Replayer (fills, fees included, funding excluded for Hyperliquid), Arena (second-hand exchange boards), X-Trades (calls audited, fees excluded) — each proves a different thing, each has a stated hole.</Rule>
          </ul>
        </Section>

        <Section
          n="9"
          title="Richest holders — the lesson is how they got rich, and what they lost"
          source="richest-crypto-holders-2026.md — Arkham Research, 'The 10 Richest On-Chain Crypto Individuals', 30 Nov 2026 snapshot"
        >
          <p className="text-zinc-400">All dollar figures are Arkham&apos;s 30 Nov 2026 on-chain snapshot unless stated otherwise. Arkham states its figures cover only the wallets it has attributed to a person — not a full measure of wealth. Same coins, different dollar amount on a different day.</p>
          <ul className="space-y-2">
            <Rule><b className="text-white">Money was made early or by building, not by chart trading.</b> Satoshi $65B (mined 2009–10, never sold); Justin Sun $2.3B on-chain (TRX ICO $70M in 2017 + founder allocation + exchanges + TRON as USDT rail); Vitalik $376M (Ethereum genesis allocation ~$0.30/ETH, held, donated down from 662,810 ETH); Stefan George $74M (founded Gnosis, 2017 ICO sold only ~4% of GNO); Patricio Worthalter $68M (early ETH holder from 2014 + founded POAP). None of them got rich from a trading system — no entry/exit/stop rules exist in their writing to copy.</Rule>
            <Rule><b className="text-white">4 of 10 cannot spend it — the lost-keys protocol.</b> James Howells $478M (~8,000 BTC, hard drive in a landfill since 2013 — High Court claim dismissed Jan 2025, physical hunt ended Aug 2025); Stefan Thomas $418M (7,002 BTC on an IronKey, password lost, 8 of 10 attempts used, 2 left — no confirmed recovery as of mid-2026); Rain Lohmus $416M (250,000 ETH from the 2014 ICO at ~$0.30, keys lost — wallet untouched, worth over $1B in Aug 2025 at higher ETH prices); Clifton Collins $209M remaining (6,000 BTC at ~$5 in 2011–12, all 12 keys on one A4 sheet in a fishing-rod case — 2,500 BTC of it has been moved by Irish authorities in 2026, not recovered by him).</Rule>
            <Rule><b className="text-white">The protocol (from their own words and cases).</b> Stefan Thomas, X 2021: &ldquo;Test your backups regularly to make sure they are still working. An ounce of foresight could have prevented a decade of regret.&rdquo; Rules: 3 copies, 2 media, 2 locations, 1 tested restore — a restore rehearsal on a clean device, on a schedule, not &ldquo;I wrote it down once&rdquo;. Never use an attempt-limited device as the sole copy. Splitting coins across wallets helps only if the keys are split too (Collins: 12 × 500 BTC, one sheet, one hiding place — a single point of failure wearing a diversification costume). A hiding place is not a backup — it must survive the owner being absent. Design for your own known failure mode (Lohmus knew he loses passwords; a system depending on never losing one was the wrong system for him). A single private key with no recovery path is a single point of failure — for a large holding use multisig (e.g. 2-of-3) or social-recovery / inheritance, and test a recovery with a different signer.</Rule>
            <Rule><b className="text-white">Best learning source in the list: Vitalik.</b> vitalik.ca + Ethereum whitepaper + <i>Proof of Stake</i> (2022) + Lex Fridman #80. Satoshi: Bitcoin whitepaper (2008) + forum posts — no book/course/video. Justin Sun: X @justinsuntron + Hurun dialogue. Howells, Lohmus, Collins, @luggisdoteth ($34M): no public teaching source exists — stated plainly, not invented.</Rule>
            <Rule><b className="text-white">Also in the file (former top-10):</b> Ansem ($7.8M now, was $88M — Solana memecoin trader) and James Fickel ($8.8M now — invested $400K in ETH in 2016 at ~$0.80, then lost ~$43M on a leveraged ETH-vs-BTC bet). Leverage is how fortunes in this list were lost, not made.</Rule>
          </ul>
        </Section>
      </div>

      <section className="mt-8 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 shadow-md shadow-black/30">
        <h2 className="text-xl font-bold text-white">What to do next</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-zinc-300">
          <li>Pick one Top 3 strategy, read its full card on <Link href="/strategies" className="font-semibold text-emerald-400 underline">Strategies</Link>, and paper-trade it — never live first.</li>
          <li>Size every paper trade with the <Link href="/signals#risk-calculator" className="font-semibold text-emerald-400 underline">risk calculator</Link> (1% default) and journal every trade.</li>
          <li>Backtest gate: ≥20 trades before any rule is trusted. Paper → live only after 30+ profitable paper days with max drawdown under 10%.</li>
          <li>Sources for everything above live in <code className="text-zinc-200">~/workspace/trading/</code>: crypto-trading-plan.md, crypto-strategy-bible.md, crypto-trading-resources.md, onchain-analytics-deep-learning.md, youtube-channels-learning.md, books-and-channels-deep-learning.md, richest-crypto-holders-2026.md.</li>
        </ul>
      </section>
      <div className="h-8" />
    </div>
  );
}

export default function LearnPage() {
  return (
    <RequireAuth>
      <LearnPageInner />
    </RequireAuth>
  );
}
