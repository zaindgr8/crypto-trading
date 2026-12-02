"use client";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { ACCESS_NOTE, useSession } from "@/lib/access";
import SignInModal from "@/components/SignInModal";

/**
 * Get Access button — the single entry point for TradeMate.
 *
 * Real Supabase Auth now: clicking opens the sign-in box (sign-in or create
 * account). After sign-in the user is taken into the app (Dashboard) and the
 * button reads "You're in ✓". The session is a real Supabase session,
 * followed live via useSession — no dummy session any more.
 */
export default function GetAccessButton({ variant }: { variant: "nav" | "hero" | "text" }) {
  const router = useRouter();
  const pathname = usePathname();
  const { session } = useSession();
  const [modalOpen, setModalOpen] = useState(false);

  const handleClick = () => {
    if (session) {
      // Already signed in: go into the app.
      router.push("/dashboard");
      return;
    }
    setModalOpen(true);
  };

  const handleSignedIn = () => {
    // After signing in from the landing page, take the user into the app.
    if (pathname === "/") router.push("/dashboard");
  };

  const label = session ? "You're in ✓" : "Get Access";

  return (
    <>
      {variant === "nav" ? (
        <button
          type="button"
          onClick={handleClick}
          title={ACCESS_NOTE}
          className="shrink-0 rounded-full bg-emerald-500 px-4 py-2 text-sm font-bold text-zinc-950 shadow-md shadow-emerald-500/30 transition-all hover:-translate-y-px hover:bg-emerald-400"
        >
          {label}
        </button>
      ) : variant === "hero" ? (
        <button
          type="button"
          onClick={handleClick}
          title={ACCESS_NOTE}
          className="rounded-xl bg-emerald-500 px-8 py-3.5 text-lg font-bold text-zinc-950 shadow-lg shadow-emerald-500/30 transition-all hover:-translate-y-px hover:bg-emerald-400"
        >
          {label} →
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="text-sm font-semibold text-emerald-400 hover:text-emerald-300"
        >
          {session ? "You're in ✓ — open the Dashboard →" : "Get access to open →"}
        </button>
      )}

      <SignInModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSignedIn={handleSignedIn}
      />
    </>
  );
}
