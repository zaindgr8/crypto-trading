"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ACCESS_NOTE,
  ACCESS_STORAGE_KEY,
  LOGIN_REQUIRED,
  OPEN_ACCESS_MESSAGE,
} from "@/lib/access";

/**
 * Get Access button — the single entry point for TradeMate access.
 *
 * Today (LOGIN_REQUIRED = false): no login, no paywall, no form. Clicking
 * grants open access immediately, shows a confirmation modal, and offers the
 * Analyser. The grant is remembered in localStorage so the button shows
 * "You're in" on later visits.
 *
 * When LOGIN_REQUIRED is flipped to true: clicking routes to /login instead.
 * No fake login form exists today — that page is built when the gate flips.
 */
export default function GetAccessButton({ variant }: { variant: "nav" | "hero" }) {
  const router = useRouter();
  const [granted, setGranted] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(ACCESS_STORAGE_KEY) === "open") setGranted(true);
    } catch {
      /* storage unavailable — access still works, just not remembered */
    }
  }, []);

  const handleClick = () => {
    if (LOGIN_REQUIRED) {
      // Gate is on: sign-in is required to get access (login page ships then).
      router.push("/login");
      return;
    }
    try {
      localStorage.setItem(ACCESS_STORAGE_KEY, "open");
    } catch {
      /* ignore */
    }
    setGranted(true);
    setShowConfirm(true);
  };

  const label = granted ? "You're in ✓" : "Get Access";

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
      ) : (
        <button
          type="button"
          onClick={handleClick}
          title={ACCESS_NOTE}
          className="rounded-xl bg-emerald-500 px-8 py-3.5 text-lg font-bold text-zinc-950 shadow-lg shadow-emerald-500/30 transition-all hover:-translate-y-px hover:bg-emerald-400"
        >
          {label} →
        </button>
      )}

      {showConfirm && !LOGIN_REQUIRED && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Access granted"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setShowConfirm(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-emerald-500/40 bg-zinc-900 p-6 shadow-2xl shadow-black/60"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="inline-block rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
              Access granted — free &amp; open
            </p>
            <h2 className="mt-3 text-2xl font-black text-white">You&rsquo;re in.</h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-300">{OPEN_ACCESS_MESSAGE}</p>
            <p className="mt-2 text-xs text-zinc-500">
              No account, no payment — every tool is open to you right now: Analyser, Signals,
              Paper Trading, Copy Trading, Strategies and Learn.
            </p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <Link
                href="/analyser"
                className="flex-1 rounded-xl bg-emerald-500 px-4 py-2.5 text-center text-sm font-bold text-zinc-950 shadow-md shadow-emerald-500/30 transition-all hover:bg-emerald-400"
              >
                Go to the Analyser →
              </Link>
              <button
                type="button"
                onClick={() => setShowConfirm(false)}
                className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white transition-all hover:bg-zinc-800"
              >
                Stay here
              </button>
            </div>
            <p className="mt-4 text-center text-xs text-zinc-500">{ACCESS_NOTE}</p>
          </div>
        </div>
      )}
    </>
  );
}
