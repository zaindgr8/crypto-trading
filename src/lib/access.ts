// Access control for TradeMate — single source of truth for the Get Access flow.
//
// TODAY (Zain, 2 Dec 2026): LOGIN_REQUIRED = false — everyone can access right
// now, no login, no paywall, no form. Get Access shows an open-access
// confirmation and takes the user straight to the Analyser.
//
// SOON: flip LOGIN_REQUIRED to true when the login system is ready. Get Access
// will then require sign-in (route to /login) instead of granting open access.
// Nothing else needs to change — every Get Access button reads this flag.
export const LOGIN_REQUIRED = false;

// Shown next to the Get Access button and in the confirmation, so the coming
// login gate is visible and honest, never a surprise.
export const ACCESS_NOTE =
  "Free access for now — soon Get Access will ask you to sign in.";

export const OPEN_ACCESS_MESSAGE =
  "You're in — TradeMate is free and open right now. Login-gated access is coming soon.";

export const ACCESS_STORAGE_KEY = "trademate-access-granted";
