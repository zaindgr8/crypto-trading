// Line icons, one set, one size, one stroke. 16px, stroke 1.5, currentColor.
// Icons take the colour of their text role — they never get their own colour.
// Use these instead of emoji anywhere in the UI.
import type { ReactNode } from "react";

function Base({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`h-4 w-4 shrink-0 ${className}`}
    >
      {children}
    </svg>
  );
}

export function IconCheck({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <path d="M4 12.5l5 5L20 6.5" />
    </Base>
  );
}

export function IconX({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <path d="M6 6l12 12M18 6L6 18" />
    </Base>
  );
}

export function IconAlert({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <path d="M12 3.5L22 20H2L12 3.5z" />
      <path d="M12 10v4.5" />
      <path d="M12 17.5h.01" />
    </Base>
  );
}

export function IconInfo({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5" />
      <path d="M12 7.5h.01" />
    </Base>
  );
}

export function IconArrowRight({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <path d="M4 12h16" />
      <path d="M14 6l6 6-6 6" />
    </Base>
  );
}

export function IconArrowUpRight({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <path d="M7 17L17 7" />
      <path d="M8 7h9v9" />
    </Base>
  );
}

export function IconTrendUp({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <path d="M3 17l6-6 4 4 8-8" />
      <path d="M15 7h6v6" />
    </Base>
  );
}

export function IconTrendDown({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <path d="M3 7l6 6 4-4 8 8" />
      <path d="M21 13v6h-6" />
    </Base>
  );
}

export function IconEye({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z" />
      <circle cx="12" cy="12" r="2.5" />
    </Base>
  );
}

export function IconEyeOff({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <path d="M4 4l16 16" />
      <path d="M10.6 5.6A10.9 10.9 0 0 1 12 5.5c6.5 0 10 6.5 10 6.5a17.6 17.6 0 0 1-3.2 3.9M6.6 6.6A16.9 16.9 0 0 0 2 12s3.5 6.5 10 6.5c1.5 0 2.8-.3 4-.9" />
    </Base>
  );
}

export function IconPlus({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <path d="M12 5v14M5 12h14" />
    </Base>
  );
}

export function IconMinus({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <path d="M5 12h14" />
    </Base>
  );
}

export function IconChevronDown({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <path d="M6 9l6 6 6-6" />
    </Base>
  );
}

export function IconExternal({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <path d="M15 3h6v6" />
      <path d="M10 14L21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </Base>
  );
}

export function IconLock({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <rect x="4" y="10" width="16" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </Base>
  );
}

export function IconRefresh({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <path d="M21 12a9 9 0 1 1-2.6-6.4" />
      <path d="M21 3v6h-6" />
    </Base>
  );
}

export function IconTarget({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1" />
    </Base>
  );
}

export function IconShield({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <path d="M12 2.5l8 3v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10v-6l8-3z" />
      <path d="M8.5 12l2.5 2.5 4.5-5" />
    </Base>
  );
}

export function IconClock({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </Base>
  );
}

export function IconBook({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <path d="M2 4.5A2.5 2.5 0 0 1 4.5 2H20v17.5H4.5A2.5 2.5 0 0 0 2 22V4.5z" />
      <path d="M20 19.5V2" />
      <path d="M6 7h8" />
    </Base>
  );
}

export function IconWallet({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <rect x="2.5" y="5" width="19" height="14" rx="2" />
      <path d="M2.5 9.5h19" />
      <path d="M6 15h4" />
    </Base>
  );
}

export function IconCopy({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </Base>
  );
}

export function IconSearch({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.8-3.8" />
    </Base>
  );
}

export function IconMenu({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </Base>
  );
}

export function IconUsers({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.5a3.5 3.5 0 0 1 0 7" />
      <path d="M17.5 14a6.5 6.5 0 0 1 4 6" />
    </Base>
  );
}

export function IconChart({ className }: { className?: string }) {
  return (
    <Base className={className}>
      <path d="M3 3v18h18" />
      <path d="M7 15l4-5 3 3 5-7" />
    </Base>
  );
}
