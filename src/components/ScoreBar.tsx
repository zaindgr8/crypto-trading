export default function ScoreBar({ label, value, max, note }: { label: string; value: number; max: number; note?: string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const bar = pct >= 70 ? "bg-emerald-400" : pct >= 45 ? "bg-amber-400" : "bg-red-400";
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-zinc-200">{label}</span>
        <span className="text-sm font-bold text-white">
          {value} <span className="font-normal text-zinc-500">/ {max}</span>
        </span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-zinc-800">
        <div
          className={`h-full rounded-full ${bar} transition-[width] duration-700 ease-out`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {note && <p className="mt-1.5 text-xs leading-relaxed text-zinc-500">{note}</p>}
    </div>
  );
}
