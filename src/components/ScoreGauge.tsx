"use client";

// 0–100 score gauge (SVG ring). Colour follows the verdict:
// accent ≥60, warn ≥45, down below. Static ring, no animation.
export default function ScoreGauge({ score, verdict }: { score: number; verdict: string }) {
  const r = 44;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, score));
  const colour = pct >= 60 ? "#10b981" : pct >= 45 ? "#d9a648" : "#e5484d";
  const verdictColour = pct >= 60 ? "text-up" : pct >= 45 ? "text-warn" : "text-down";
  return (
    <div className="flex flex-col items-center">
      <div className="relative h-28 w-28">
        <svg viewBox="0 0 112 112" className="h-28 w-28 -rotate-90">
          <circle cx="56" cy="56" r={r} fill="none" stroke="#232325" strokeWidth="9" />
          <circle
            cx="56"
            cy="56"
            r={r}
            fill="none"
            stroke={colour}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c - (c * pct) / 100}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-3xl font-medium tabular-nums leading-none text-ink">{score}</span>
          <span className="meta mt-0.5">/ 100</span>
        </div>
      </div>
      <span className={`mt-2 font-mono text-xs font-medium ${verdictColour}`}>{verdict}</span>
    </div>
  );
}
