// Access control for TradeMate — single source of truth for the sign-in gate.
//
// TODAY (Zain, 2 Dec 2026): DUMMY_AUTH = true — the landing page is public,
// and every tool (Analyser, Signals, Paper Trading, Copy Trading, Strategies,
// Learn) sits behind a DUMMY sign-in box. ANY details work: name, email and
// password just need to be non-empty. There is NO real auth, NO backend, and
// NOTHING is sent anywhere — the session lives only in this browser's
// localStorage. That is deliberate: real accounts come later.
//
// LATER: flip DUMMY_AUTH to false and replace the dummy sign-in with the real
// login system. Do NOT change the gating — every tool page and the Nav read
// this flag and the session helpers below, so the gate itself stays the same.
export const DUMMY_AUTH = true;

// Shown next to Get Access and in the sign-in box, so the demo is visible
// and honest, never a surprise.
export const ACCESS_NOTE =
  "Free for now — sign in with any details to enter. Real accounts coming soon.";

export const DEMO_SIGNIN_NOTE =
  "Demo sign-in for now — any details work. Real accounts coming soon.";

export const SESSION_STORAGE_KEY = "trademate-session";

export type Session = { name: string; email: string };

export const AUTH_CHANGED_EVENT = "trademate-auth-changed";

function safeStorage(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readSession(): Session | null {
  const store = safeStorage();
  if (!store) return null;
  try {
    const raw = store.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session;
    if (typeof parsed?.name === "string" && parsed.name.trim() && typeof parsed?.email === "string" && parsed.email.trim()) {
      return { name: parsed.name.trim(), email: parsed.email.trim() };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveSession(name: string, email: string): Session {
  const session: Session = { name: name.trim(), email: email.trim() };
  safeStorage()?.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  notifyAuthChanged();
  return session;
}

export function clearSession(): void {
  safeStorage()?.removeItem(SESSION_STORAGE_KEY);
  notifyAuthChanged();
}

export function notifyAuthChanged(): void {
  try {
    window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
  } catch {
    /* ignore */
  }
}
