"use client";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { ACCESS_NOTE, useSession } from "@/lib/access";
import SignInModal from "@/components/SignInModal";
import { IconArrowRight } from "@/components/icons";

/**
 * Get Access button — the single entry point for TradeMate.
 *
 * Real Supabase Auth now: clicking opens the sign-in box (sign-in or create
 * account). After sign-in the user is taken into the app (Dashboard) and the
 * button reads "You're in". The session is a real Supabase session,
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

  const label = session ? "You're in" : "Get Access";

  return (
    <>
      {variant === "nav" ? (
        <button type="button" onClick={handleClick} title={ACCESS_NOTE} className="btn-primary h-9 shrink-0 px-4">
          {label}
        </button>
      ) : variant === "hero" ? (
        <button
          type="button"
          onClick={handleClick}
          title={ACCESS_NOTE}
          className="btn-primary h-12 px-8 text-base"
        >
          {label}
          <IconArrowRight />
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-accent-ink transition-colors duration-150 hover:text-ink"
        >
          {session ? "You're in — open the Dashboard" : "Get access to open"}
          <IconArrowRight />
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
