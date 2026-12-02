"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ACCESS_NOTE,
  AUTH_CHANGED_EVENT,
  DUMMY_AUTH,
  readSession,
  type Session,
} from "@/lib/access";
import SignInModal from "@/components/SignInModal";

/**
 * Get Access button — the single entry point for TradeMate.
 *
 * DUMMY_AUTH = true: clicking opens the dummy sign-in box. ANY details work
 * (name, email, password — non-empty only). No backend, nothing sent anywhere.
 * After sign-in the user is taken into the app (Analyser) and the button reads
 * "You're in ✓". The session is remembered in localStorage.
 *
 * When DUMMY_AUTH is replaced by real auth later, this button opens the real
 * sign-in instead — the gating around it does not change.
 */
export default function GetAccessButton({ variant }: { variant: "nav" | "hero" | "text" }) {
  const router = useRouter();
  const pathname = usePathname();
  const [session, setSession] = useState<Session | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    const refresh = () => setSession(readSession());
    refresh();
    window.addEventListener(AUTH_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, refresh);
  }, []);

  const handleClick = () => {
    if (session) {
      // Already signed in: go into the app.
      router.push("/analyser");
      return;
    }
    if (DUMMY_AUTH) {
      setModalOpen(true);
      return;
    }
    router.push("/login");
  };

  const handleSignedIn = () => {
    // After signing in from the landing page, take the user into the app.
    if (pathname === "/") router.push("/analyser");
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
          {session ? "You're in ✓ — open the Analyser →" : "Get access to open →"}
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
