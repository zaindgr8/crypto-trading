"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/analyser", label: "Analyser" },
  { href: "/paper", label: "Paper Trading" },
  { href: "/copy", label: "Copy Trading" },
  { href: "/strategies", label: "Strategies" },
];

export default function Nav() {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-40 border-b border-zinc-800 bg-zinc-950/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-xl font-black text-zinc-950">T</span>
          <span className="text-lg font-bold tracking-tight text-white">
            Trade<span className="text-emerald-400">Mate</span>
          </span>
          <span className="hidden rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-300 sm:inline">Crypto · Paper only</span>
        </Link>
        <nav className="no-scrollbar flex items-center gap-1 overflow-x-auto whitespace-nowrap">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={`rounded-lg px-3 py-2 text-sm font-medium ${
                path === l.href ? "bg-emerald-500/15 text-emerald-300" : "text-zinc-300 hover:bg-zinc-800 hover:text-white"
              }`}
            >
              {l.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
