"use client";
import { useState } from "react";
import { DEMO_SIGNIN_NOTE, saveSession } from "@/lib/access";

/**
 * Dummy sign-in box (Zain, 2 Dec 2026).
 *
 * ANY details work — name, email and password only need to be non-empty.
 * There is no real auth, no backend, and nothing is sent anywhere: the
 * session is stored only in this browser's localStorage. The box says so
 * in plain text. Real accounts replace this box later; the gate stays.
 */
export default function SignInModal({
  open,
  onClose,
  onSignedIn,
}: {
  open: boolean;
  onClose: () => void;
  onSignedIn?: () => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  if (!open) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !password.trim()) {
      setError("Please fill in all three fields — any details work.");
      return;
    }
    saveSession(name, email);
    setError("");
    onSignedIn?.();
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sign in to TradeMate"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-emerald-500/40 bg-zinc-900 p-6 shadow-2xl shadow-black/60"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="inline-block rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
          Get Access — free for now
        </p>
        <h2 className="mt-3 text-2xl font-black text-white">Sign in to TradeMate</h2>
        <p className="mt-1 text-sm text-zinc-400">
          Enter any details to get in — every tool unlocks straight away.
        </p>

        <form onSubmit={submit} className="mt-5 flex flex-col gap-3">
          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              autoComplete="name"
              className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Any password"
              autoComplete="current-password"
              className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
            />
          </label>
          {error && <p className="text-sm font-medium text-red-400">{error}</p>}
          <button
            type="submit"
            className="mt-1 rounded-xl bg-emerald-500 px-4 py-3 text-base font-bold text-zinc-950 shadow-md shadow-emerald-500/30 transition-all hover:bg-emerald-400"
          >
            Sign in →
          </button>
        </form>

        <p className="mt-4 text-center text-xs leading-relaxed text-zinc-500">{DEMO_SIGNIN_NOTE} Nothing is sent anywhere — your details stay in this browser only.</p>
        <button
          type="button"
          onClick={onClose}
          className="mt-3 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white transition-all hover:bg-zinc-800"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
