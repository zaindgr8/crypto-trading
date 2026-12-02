"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AUTH_CHANGED_EVENT,
  DUMMY_AUTH,
  readSession,
  type Session,
} from "@/lib/access";
import SignInModal from "@/components/SignInModal";

/**
 * Gate for every tool page (Analyser, Signals, Paper, Copy, Strategies, Learn).
 *
 * While DUMMY_AUTH is true, an unsigned visitor sees the sign-in box instead
 * of the tool — the tool content is not rendered at all until sign-in. After
 * dummy sign-in (any details), the tool renders exactly as before.
 *
 * Initial state is "guest" on purpose: server-rendered HTML for a tool page
 * therefore contains the sign-in box, not the tool, for an unsigned visitor.
 * A signed-in visitor's session is picked up in useEffect and the tool
 * appears without a reload.
 */
export default function RequireAuth({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [checked, setChecked] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    const refresh = () => {
      setSession(readSession());
      setChecked(true);
    };
    refresh();
    window.addEventListener(AUTH_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, refresh);
  }, []);

  if (!DUMMY_AUTH) return <>{children}</>;

  // Signed in: the tool, exactly as before.
  if (checked && session) return <>{children}</>;

  // Unsigned: the sign-in box, not the tool.
  return (
    <div className="mx-auto max-w-2xl px-4 py-14 text-center">
      <p className="mx-auto inline-block rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
        Sign in required
      </p>
      <h1 className="mt-4 text-3xl font-black text-white">Sign in to use this tool</h1>
      <p className="mx-auto mt-3 max-w-lg text-zinc-400">
        This tool sits behind Get Access. Sign in with any details — it takes ten seconds, and
        everything unlocks straight away.
      </p>
      <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="rounded-xl bg-emerald-500 px-8 py-3 text-base font-bold text-zinc-950 shadow-lg shadow-emerald-500/30 transition-all hover:-translate-y-px hover:bg-emerald-400"
        >
          Sign in →
        </button>
        <Link
          href="/"
          className="rounded-xl border border-zinc-700 bg-zinc-900 px-6 py-3 text-base font-semibold text-white transition-all hover:bg-zinc-800"
        >
          ← Back to the landing page
        </Link>
      </div>
      <p className="mt-4 text-xs text-zinc-500">
        Demo sign-in for now — any details work. Real accounts coming soon.
      </p>
      <SignInModal open={modalOpen} onClose={() => setModalOpen(false)} />
    </div>
  );
}
