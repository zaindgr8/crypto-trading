export default function ScoreBar({ label, value, max, note }: { label: string; value: number; max: number; note?: string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const bar = pct >= 70 ? "bg-accent" : pct >= 45 ? "bg-warn" : "bg-down";
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-ink2">{label}</span>
        <span className="font-mono text-sm font-medium tabular-nums text-ink">
          {value} <span className="text-ink3">/ {max}</span>
        </span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded bg-ink/10">
        <div className={`h-full rounded ${bar}`} style={{ width: `${pct}%` }} />
      </div>
      {note && <p className="mt-1.5 text-xs leading-relaxed text-ink3">{note}</p>}
    </div>
  );
}
