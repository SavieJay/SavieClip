import Link from "next/link";
import { Logo } from "./logo";
import { NotificationBell } from "./notification-bell";
import { SignOutButton } from "./sign-out-button";

export function AppHeader({ minutesLeft }: { minutesLeft?: number }) {
  return (
    <header className="border-b border-line bg-white/80 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
        <div className="flex items-center gap-8">
          <Logo />
          <nav className="hidden gap-5 text-sm text-ink-soft sm:flex">
            <Link href="/dashboard" className="hover:text-ink">Projects</Link>
            <Link href="/calendar" className="hover:text-ink">Calendar</Link>
            <Link href="/accounts" className="hover:text-ink">Accounts</Link>
            <Link href="/brand" className="hover:text-ink">Brand</Link>
            <Link href="/billing" className="hover:text-ink">Billing</Link>
            <Link href="/settings" className="hover:text-ink">Settings</Link>
          </nav>
        </div>
        <div className="flex items-center gap-3">
          {minutesLeft !== undefined && (
            <Link href="/billing" className="rounded-full bg-paper px-3 py-1.5 text-xs font-medium text-ink-soft ring-1 ring-line hover:text-ink">
              {minutesLeft} export min left
            </Link>
          )}
          <NotificationBell />
          <SignOutButton />
        </div>
      </div>
    </header>
  );
}
