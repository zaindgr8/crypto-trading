// Supabase client for TradeMate (browser only).
//
// Uses ONLY the publishable key — it is safe to ship in the browser bundle
// and is what Supabase Auth needs. The secret key must NEVER appear in this
// repo, in any env file, or in any commit. If a server-side key is ever
// needed, it goes in a Vercel server env var set by the site owner, not here.
//
// Env vars (set in .env.local for local dev, in Vercel for the live site):
//   NEXT_PUBLIC_SUPABASE_URL
//   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

// True when the app can actually talk to Supabase Auth. When false, the
// sign-in box says so plainly instead of crashing or silently failing.
export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);

// Null when the env vars are missing — callers must check before using it.
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY)
  : null;
