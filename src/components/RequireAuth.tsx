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
    <div className="mx-auto max-w-2xl px-6 py-14 text-center">
      <p className="meta">Sign in required</p>
      <h1 className="mt-4 text-3xl font-medium leading-tight text-ink">Sign in to use this tool</h1>
      <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-ink2">
        This tool sits behind Get Access. Create a free account or sign in — it takes ten
        seconds, and everything opens straight away.
      </p>
      <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
        <button type="button" onClick={() => setModalOpen(true)} className="btn-primary h-12 px-8 text-base">
          Sign in →
        </button>
        <Link href="/" className="btn-secondary h-12 px-6 text-base">
          Back to the landing page
        </Link>
      </div>
      <p className="mt-4 text-xs text-ink3">
        Real accounts — your details are stored securely with Supabase.
      </p>
      <SignInModal open={modalOpen} onClose={() => setModalOpen(false)} />
    </div>
  );
}
