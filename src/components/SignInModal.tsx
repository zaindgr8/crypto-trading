"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { REAL_SIGNIN_NOTE } from "@/lib/access";

/**
 * Sign-in box — real Supabase Auth (email + password), sign-in and sign-up.
 *
 * POSITIONING FIX (Zain, 2 Dec 2026): the old box was rendered inside the
 * sticky Nav header, whose `backdrop-blur` creates a containing block for
 * `fixed` descendants — so `fixed inset-0` was clipped to the header and the
 * box was cut off at the top of the screen. This box is now rendered through
 * a React portal straight into document.body, so it is positioned against
 * the real viewport: centred on desktop and mobile, max 90dvh tall with its
 * own scroll, safe margins on small screens, backdrop blur + dim, click the
 * backdrop or press Esc to close, a visible X, and focus on the first field.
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
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const [mounted, setMounted] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  // Portal target: only on the client, after mount.
  useEffect(() => {
    setMounted(true);
  }, []);

  // Focus the first field when the box opens; Esc closes it.
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => emailRef.current?.focus(), 50);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  // Lock background scroll while the box is open.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open ]);

  if (!open || !mounted) return null;

  const switchMode = (next: "signin" | "signup") => {
    setMode(next);
    setError("");
    setInfo("");
  };

  const friendlyError = (message: string): string => {
    const m = message.toLowerCase();
    if (m.includes("invalid login credentials")) return "Wrong email or password — please try again.";
    if (m.includes("user already registered") || m.includes("already registered"))
      return "An account with this email already exists — sign in instead.";
    if (m.includes("password should be at least")) return "Password must be at least 6 characters.";
    if (m.includes("email")) return "That email doesn't look right — check it and try again.";
    if (m.includes("too many requests") || m.includes("rate limit"))
      return "Too many attempts — wait a minute and try again.";
    return message || "Something went wrong — please try again.";
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setInfo("");
    if (!supabase) return;
    if (!email.trim() || !password) {
      setError("Please fill in your email and password.");
      return;
    }
    if (mode === "signup" && password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    setLoading(true);
    try {
      if (mode === "signup") {
        const { data, error: err } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { name: name.trim() || undefined } },
        });
        if (err) {
          setError(friendlyError(err.message));
          return;
        }
        if (data.session) {
          // Signed straight in (email confirmation off).
          onSignedIn?.();
          onClose();
          return;
        }
        // Account created but email confirmation is on: tell the user plainly.
        setInfo(
          "Account created — check your inbox for a confirmation email, then come back and sign in."
        );
        setMode("signin");
        return;
      }
      const { error: err } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (err) {
        setError(friendlyError(err.message));
        return;
      }
      onSignedIn?.();
      onClose();
    } finally {
      setLoading(false);
    }
  };

  const box = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === "signup" ? "Create a TradeMate account" : "Sign in to TradeMate"}
      className="fixed inset-0 z-[100] flex overflow-y-auto bg-black/70 p-4 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      {/* m-auto centres vertically AND lets the overlay scroll when the box is taller than the screen. */}
      <div
        className="relative m-auto max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-emerald-500/40 bg-zinc-900 p-6 shadow-2xl shadow-black/60"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full text-lg font-bold text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-white"
        >
          ✕
        </button>

        <p className="inline-block rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
          Get Access — free for now
        </p>
        <h2 className="mt-3 pr-8 text-2xl font-black text-white">
          {mode === "signup" ? "Create your account" : "Welcome back"}
        </h2>
        <p className="mt-1 text-sm text-zinc-400">
          {mode === "signup"
            ? "One account unlocks every tool — Analyser, Signals, Winners, Paper Trading and more."
            : "Sign in to unlock every TradeMate tool."}
        </p>

        {!isSupabaseConfigured ? (
          <p className="mt-5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm leading-relaxed text-amber-200">
            Sign-in isn&rsquo;t connected yet — ask the site owner to add the Supabase keys in
            Vercel (Project Settings → Environment Variables).
          </p>
        ) : (
          <form onSubmit={submit} className="mt-5 flex flex-col gap-3">
            {mode === "signup" && (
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
            )}
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Email</span>
              <input
                ref={emailRef}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
                className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Password</span>
              <span className="relative mt-1 block">
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "signup" ? "At least 6 characters" : "Your password"}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  required
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2.5 pr-12 text-sm text-white placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-zinc-400 hover:text-white"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </span>
            </label>
            {error && (
              <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm font-medium text-red-300">
                {error}
              </p>
            )}
            {info && (
              <p role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm font-medium text-emerald-200">
                {info}
              </p>
            )}
            <button
              type="submit"
              disabled={loading}
              className="mt-1 rounded-xl bg-emerald-500 px-4 py-3 text-base font-bold text-zinc-950 shadow-md shadow-emerald-500/30 transition-all hover:bg-emerald-400 disabled:opacity-60"
            >
              {loading ? "Please wait…" : mode === "signup" ? "Create account →" : "Sign in →"}
            </button>
          </form>
        )}

        <p className="mt-4 text-center text-sm text-zinc-400">
          {mode === "signup" ? (
            <>
              Already have an account?{" "}
              <button type="button" onClick={() => switchMode("signin")} className="font-bold text-emerald-400 hover:text-emerald-300">
                Sign in
              </button>
            </>
          ) : (
            <>
              Don&rsquo;t have an account?{" "}
              <button type="button" onClick={() => switchMode("signup")} className="font-bold text-emerald-400 hover:text-emerald-300">
                Create one
              </button>
            </>
          )}
        </p>
        <p className="mt-3 text-center text-xs leading-relaxed text-zinc-500">{REAL_SIGNIN_NOTE}</p>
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

  return createPortal(box, document.body);
}
