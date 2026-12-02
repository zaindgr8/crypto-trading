"use client";
import Link from "next/link";
import { useState } from "react";
import { useSession } from "@/lib/access";
import SignInModal from "@/components/SignInModal";

/**
 * Gate for every tool page (Analyser, Signals, Winners, Paper, Copy,
 * Strategies, Learn).
 *
 * An unsigned visitor sees the sign-in panel instead of the tool — the tool
 * content is not rendered at all until Supabase sign-in. After sign-in the
 * tool renders exactly as before. The session comes from Supabase Auth
 * (useSession follows onAuthStateChange), so sign-in / sign-out update the
 * gate without a reload. `checked` is false until the first session read
 * completes, so an unsigned visitor never briefly sees a tool.
 */
export default function RequireAuth({ children }: { children: React.ReactNode }) {
  const { session, checked } = useSession();
  const [modalOpen, setModalOpen] = useState(false);

  // Signed in: the tool, exactly as before.
  if (checked && session) return <>{children}</>;

  // Still checking the session: show nothing yet (never flash the tool).
  if (!checked) return null;

  // Unsigned: the sign-in panel, not the tool.
  return (
    <div className="mx-auto max-w-2xl px-4 py-14 text-center">
      <p className="mx-auto inline-block rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
        Sign in required
      </p>
      <h1 className="mt-4 text-3xl font-black text-white">Sign in to use this tool</h1>
      <p className="mx-auto mt-3 max-w-lg text-zinc-400">
        This tool sits behind Get Access. Create a free account or sign in — it takes ten
        seconds, and everything unlocks straight away.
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
        Real accounts — your details are stored securely with Supabase.
      </p>
      <SignInModal open={modalOpen} onClose={() => setModalOpen(false)} />
    </div>
  );
}
