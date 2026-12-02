"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  AUTH_CHANGED_EVENT,
  clearSession,
  readSession,
  type Session,
} from "@/lib/access";
import GetAccessButton from "@/components/GetAccessButton";
import SignInModal from "@/components/SignInModal";

const LINKS = [
  { href: "/analyser", label: "Analyser" },
  { href: "/signals", label: "Signals" },
  { href: "/winners", label: "Winners" },
  { href: "/paper", label: "Paper Trading" },
  { href: "/copy", label: "Copy Trading" },
  { href: "/strategies", label: "Strategies" },
  { href: "/learn", label: "Learn" },
];

export default function Nav() {
  const path = usePathname();
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    const refresh = () => setSession(readSession());
    refresh();
    window.addEventListener(AUTH_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, refresh);
  }, []);

  // Tool links sit behind the dummy sign-in: an unsigned click opens the
  // sign-in box instead of navigating. Signed-in clicks navigate as normal.
  const handleToolClick = (e: React.MouseEvent) => {
    if (!session) {
      e.preventDefault();
      setModalOpen(true);
    }
  };

  const signOut = () => {
    clearSession();
    setSession(null);
    router.push("/");
  };

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-zinc-950/85 shadow-lg shadow-black/30 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-emerald-600 text-xl font-black text-zinc-950 shadow-md shadow-emerald-500/30">T</span>
          <span className="text-lg font-bold tracking-tight text-white">
            Trade<span className="text-emerald-400">Mate</span>
          </span>
          <span className="hidden rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-zinc-300 sm:inline">Crypto · Paper only</span>
        </Link>
        <nav className="no-scrollbar flex items-center gap-1 overflow-x-auto whitespace-nowrap">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              onClick={handleToolClick}
              aria-current={path === l.href ? "page" : undefined}
              className={`rounded-full px-3.5 py-2 text-sm font-semibold transition-colors ${
                path === l.href
                  ? "bg-emerald-500 text-zinc-950 shadow-md shadow-emerald-500/25"
                  : "text-zinc-300 hover:bg-zinc-800 hover:text-white"
              }`}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        {session ? (
          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden max-w-28 truncate text-sm font-semibold text-emerald-300 sm:inline" title={session.email}>
              Hi, {session.name.split(" ")[0]}
            </span>
            <button
              type="button"
              onClick={signOut}
              className="shrink-0 rounded-full border border-zinc-700 bg-zinc-900 px-4 py-2 text-sm font-bold text-white transition-all hover:bg-zinc-800"
            >
              Sign out
            </button>
          </div>
        ) : (
          <GetAccessButton variant="nav" />
        )}
      </div>
      <div className="h-px bg-gradient-to-r from-transparent via-emerald-500/50 to-transparent" />
      <SignInModal open={modalOpen} onClose={() => setModalOpen(false)} />
    </header>
  );
}
