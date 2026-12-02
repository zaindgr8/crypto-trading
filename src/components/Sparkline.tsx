"use client";

// Tiny live sparkline from the last N closes. No chart library needed.
export default function Sparkline({ closes, height = 48 }: { closes: number[]; height?: number }) {
  if (closes.length < 2) return <p className="text-xs text-zinc-500">Not enough data for a sparkline yet.</p>;
  const min = Math.min(...closes);
  const max = Math.max(...closes);
  const span = max - min || 1;
  const up = closes[closes.length - 1] >= closes[0];
  const points = closes
    .map((c, i) => `${(i / (closes.length - 1)) * 100},${100 - ((c - min) / span) * 90 - 5}`)
    .join(" ");
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full" style={{ height }} aria-label="Live price sparkline">
      <polyline points={points} fill="none" stroke={up ? "#34d399" : "#f87171"} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
