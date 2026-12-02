// Access control for TradeMate — single source of truth for the sign-in gate.
//
// REAL AUTH (Zain, 2 Dec 2026): Supabase Auth, email + password. The landing
// page is public; every tool (Analyser, Signals, Winners, Paper Trading, Copy
// Trading, Strategies, Learn) sits behind the sign-in box. The Supabase
// session is persisted by the Supabase client itself — there is no dummy
// localStorage session any more. Paper portfolios and copy follows stay in
// localStorage exactly as before; only the auth session moved to Supabase.
//
// The gate itself is unchanged: every tool page and the Nav read the session
// from useSession() below, and SignInModal is the single entry point.
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

export const ACCESS_NOTE = "Free for now — create an account to enter.";

export const REAL_SIGNIN_NOTE =
  "Real accounts — your details are stored securely with Supabase.";

export type Session = { name: string; email: string };

export const AUTH_CHANGED_EVENT = "trademate-auth-changed";

export function notifyAuthChanged(): void {
  try {
    window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
  } catch {
    /* ignore */
  }
}

/** Friendly display name: the account's saved name, else the email prefix. */
export function sessionFromUser(user: User | null): Session | null {
  if (!user?.email) return null;
  const metaName =
    typeof user.user_metadata?.name === "string" ? user.user_metadata.name.trim() : "";
  const name = metaName || user.email.split("@")[0] || "Trader";
  return { name, email: user.email };
}

/** One-shot read of the current Supabase session (null when signed out). */
export async function getSession(): Promise<Session | null> {
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return sessionFromUser(data.session?.user ?? null);
  } catch {
    return null;
  }
}

/** Sign out via Supabase and notify every listener. */
export async function signOutUser(): Promise<void> {
  if (supabase) {
    try {
      await supabase.auth.signOut();
    } catch {
      /* ignore — session is cleared below regardless */
    }
  }
  notifyAuthChanged();
}

/**
 * React hook for the current session. Reads the Supabase session once, then
 * follows onAuthStateChange, so sign-in / sign-up / sign-out update the Nav,
 * the gate and the Get Access button without a reload. `checked` is false
 * until the first read completes — the gate shows nothing until then, so an
 * unsigned visitor never briefly sees a tool.
 */
export function useSession(): { session: Session | null; checked: boolean } {
  const [session, setSession] = useState<Session | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (!supabase) {
      setChecked(true);
      return;
    }
    let cancelled = false;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!cancelled) {
          setSession(sessionFromUser(data.session?.user ?? null));
          setChecked(true);
        }
      })
      .catch(() => {
        if (!cancelled) setChecked(true);
      });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, s) => {
      if (!cancelled) {
        setSession(sessionFromUser(s?.user ?? null));
        setChecked(true);
      }
    });
    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, []);

  return { session, checked };
}

export { isSupabaseConfigured };
