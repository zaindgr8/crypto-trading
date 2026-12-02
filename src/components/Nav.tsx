"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { signOutUser, useSession } from "@/lib/access";
import GetAccessButton from "@/components/GetAccessButton";
import SignInModal from "@/components/SignInModal";

const LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/analyser", label: "Analyser" },
  { href: "/signals", label: "Signals" },
  { href: "/winners", label: "Winners" },
  { href: "/paper", label: "Paper Trading" },
  { href: "/copy", label: "Copy Trading" },
  { href: "/strategies", label: "Strategies" },
  { href: "/learn", label: "Learn" },
];

export default function Nav() {
  const path = usePathname();
  const router = useRouter();
  const { session } = useSession();
  const [modalOpen, setModalOpen] = useState(false);

  // Tool links sit behind real sign-in: an unsigned click opens the
  // sign-in box instead of navigating. Signed-in clicks navigate as normal.
  const handleToolClick = (e: React.MouseEvent) => {
    if (!session) {
      e.preventDefault();
      setModalOpen(true);
    }
  };

  const signOut = async () => {
    await signOutUser();
    router.push("/");
  };

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-page">
      <div className="container-app flex h-14 items-center justify-between gap-3">
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <img src="/trademate-icon.svg" alt="TradeMate logo" className="h-8 w-8 rounded-lg" />
          <span className="text-lg font-medium text-ink">
            Trade<span className="text-accent-ink">Mate</span>
          </span>
          <span className="meta hidden sm:inline">Paper only</span>
        </Link>
        <nav className="no-scrollbar flex items-center gap-1 overflow-x-auto whitespace-nowrap">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              onClick={handleToolClick}
              aria-current={path === l.href ? "page" : undefined}
              className={path === l.href ? "nav-link-active" : "nav-link"}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        {session ? (
          <div className="flex shrink-0 items-center gap-3">
            <span className="hidden max-w-28 truncate text-sm text-ink2 sm:inline" title={session.email}>
              {session.name.split(" ")[0]}
            </span>
            <button type="button" onClick={signOut} className="btn-secondary h-9 px-3">
              Sign out
            </button>
          </div>
        ) : (
          <GetAccessButton variant="nav" />
        )}
      </div>
      <SignInModal open={modalOpen} onClose={() => setModalOpen(false)} />
    </header>
  );
}
