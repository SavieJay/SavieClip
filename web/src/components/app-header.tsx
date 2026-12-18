import { Sparkles } from "lucide-react";
import Link from "next/link";
import { Logo } from "./logo";
import { BottomNav, SideNav } from "./nav-links";
import { NotificationBell } from "./notification-bell";

/**
 * The signed-in app frame: a sidebar on desktop; a top bar and a bottom bar on phones.
 * Pages render it first, then their <main>; globals.css offsets the page around it.
 */
export function AppHeader({ minutesLeft }: { minutesLeft?: number }) {
  const minutes = minutesLeft !== undefined && (
    <Link
      href="/billing"
      className="group relative flex items-center gap-2 overflow-hidden rounded-2xl bg-ink px-4 py-3 text-white shadow-lift transition duration-300 hover:-translate-y-0.5 hover:shadow-[0_12px_30px_rgb(242_84_45/0.3)]"
    >
      <span aria-hidden className="pointer-events-none absolute inset-0">
        <span className="aurora-a absolute -right-6 -top-8 size-20 rounded-full bg-flame/45 blur-2xl" />
        <span className="aurora-b absolute -bottom-10 left-6 size-16 rounded-full bg-glow/25 blur-2xl" />
      </span>
      <Sparkles className="twinkle relative size-4 text-glow" strokeWidth={2} aria-hidden />
      <span className="relative text-sm">
        <strong className="font-display text-base font-bold">{minutesLeft}</strong> export min left
      </span>
    </Link>
  );
  return (
    <>
      <aside id="app-sidebar" className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-white px-4 py-5 lg:flex">
        <div className="flex items-center justify-between px-2">
          <Logo href="/dashboard" />
          <NotificationBell />
        </div>
        <div className="mt-8 flex-1 overflow-y-auto">
          <SideNav />
        </div>
        {minutes}
      </aside>

      <header className="sticky top-0 z-30 border-b border-line/70 bg-white/75 backdrop-blur-md lg:hidden">
        <div className="flex h-14 items-center justify-between px-4">
          <Logo href="/dashboard" />
          <div className="flex items-center gap-2">
            {minutesLeft !== undefined && (
              <Link href="/billing" className="chip min-h-11 bg-paper px-3.5 text-ink ring-1 ring-line transition duration-200 active:scale-95" aria-label={`${minutesLeft} export minutes left`}>
                <Sparkles className="twinkle size-3.5 text-brand" aria-hidden />
                {minutesLeft} min
              </Link>
            )}
            <NotificationBell />
          </div>
        </div>
      </header>
      <BottomNav />
    </>
  );
}
