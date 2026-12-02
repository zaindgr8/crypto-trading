"use client";

// Animated 0–100 score gauge (SVG ring). Colour follows the verdict:
// emerald ≥60, amber ≥45, red below.
export default function ScoreGauge({ score, verdict }: { score: number; verdict: string }) {
  const r = 44;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, score));
  const colour = pct >= 60 ? "#34d399" : pct >= 45 ? "#fbbf24" : "#f87171";
  const verdictColour =
    pct >= 60 ? "bg-emerald-500/15 text-emerald-300" : pct >= 45 ? "bg-amber-500/15 text-amber-300" : "bg-red-500/15 text-red-300";
  return (
    <div className="flex flex-col items-center">
      <div className="relative h-28 w-28">
        <svg viewBox="0 0 112 112" className="h-28 w-28 -rotate-90">
          <circle cx="56" cy="56" r={r} fill="none" stroke="#27272a" strokeWidth="9" />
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
            style={{ transition: "stroke-dashoffset 0.9s ease-out" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-black leading-none text-white">{score}</span>
          <span className="mt-0.5 text-[11px] font-medium text-zinc-500">/ 100</span>
        </div>
      </div>
      <span className={`mt-2 rounded-full px-3 py-1 text-xs font-bold ${verdictColour}`}>{verdict}</span>
    </div>
  );
}
