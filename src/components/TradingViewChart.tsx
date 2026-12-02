"use client";
import { useEffect, useRef } from "react";

// Official TradingView Advanced Real-Time Chart widget embed. No API key.
export default function TradingViewChart({ symbol }: { symbol: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    ref.current.innerHTML = "";
    const script = document.createElement("script");
    script.src = "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js";
    script.type = "text/javascript";
    script.async = true;
    script.innerHTML = JSON.stringify({
      autosize: true,
      symbol: `BINANCE:${symbol}`,
      interval: "240",
      timezone: "Asia/Dubai",
      theme: "dark",
      style: "1",
      locale: "en",
      allow_symbol_change: false,
      support_host: "https://www.tradingview.com",
    });
    ref.current.appendChild(script);
  }, [symbol]);

  return (
    <div className="overflow-hidden rounded-2xl border border-zinc-800">
      <div ref={ref} className="h-[420px] w-full" />
      <p className="border-t border-zinc-800 bg-zinc-900 px-4 py-2 text-xs text-zinc-500">
        Chart by TradingView — BINANCE:{symbol}, 4h. If the chart does not load, check your connection; the score below still works from Binance / CoinGecko data.
      </p>
    </div>
  );
}
