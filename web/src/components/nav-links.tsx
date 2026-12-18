"use client";

import { CalendarDays, Clapperboard, CreditCard, Ellipsis, Link2, LogOut, Palette, Settings, Tag } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { authClient } from "@/lib/auth-client";

const MAIN = [
  { href: "/dashboard", label: "Projects", icon: Clapperboard, match: ["/dashboard", "/projects"] },
  { href: "/calendar", label: "Calendar", icon: CalendarDays, match: ["/calendar"] },
  { href: "/accounts", label: "Accounts", icon: Link2, match: ["/accounts"] },
  { href: "/brand", label: "Brand", icon: Palette, match: ["/brand"] },
];
const MORE = [
  { href: "/billing", label: "Billing", icon: CreditCard, match: ["/billing"] },
  { href: "/settings", label: "Settings", icon: Settings, match: ["/settings"] },
  { href: "/pricing", label: "Pricing", icon: Tag, match: ["/pricing"] },
];

const isActive = (path: string, match: string[]) => match.some((m) => path === m || path.startsWith(`${m}/`));

async function signOut(router: ReturnType<typeof useRouter>) {
  await authClient.signOut();
  router.push("/");
  router.refresh();
}

/** Desktop sidebar links. */
export function SideNav() {
  const path = usePathname();
  const router = useRouter();
  const item = (l: (typeof MAIN)[number]) => {
    const active = isActive(path, l.match);
    return (
      <Link
        key={l.href}
        href={l.href}
        aria-current={active ? "page" : undefined}
        className={`group relative flex min-h-11 items-center gap-3 overflow-hidden rounded-xl px-3 text-sm font-medium transition duration-200 ${
          active ? "bg-ink text-white shadow-[0_8px_20px_rgb(12_10_9/0.18)]" : "text-ink-soft hover:bg-paper hover:text-ink"
        }`}
      >
        {active && <span aria-hidden className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-gradient-to-b from-flame to-glow" />}
        <l.icon className={`size-[18px] transition-transform duration-300 group-hover:scale-110 ${active ? "text-glow" : "group-hover:-rotate-6"}`} strokeWidth={1.75} aria-hidden />
        {l.label}
      </Link>
    );
  };
  return (
    <>
      <nav aria-label="Main" className="space-y-1">{MAIN.map(item)}</nav>
      <div className="my-4 border-t border-line" />
      <nav aria-label="Account" className="space-y-1">
        {MORE.map(item)}
        <button
          type="button"
          onClick={() => signOut(router)}
          className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-ink-soft transition-colors duration-200 hover:bg-paper hover:text-ink"
        >
          <LogOut className="size-[18px]" strokeWidth={1.75} aria-hidden />
          Sign out
        </button>
      </nav>
    </>
  );
}

/** Phone bottom bar: four destinations and "More". */
export function BottomNav() {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const moreActive = MORE.some((m) => isActive(path, m.match));

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    sheet.current?.querySelector<HTMLElement>("a,button")?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      {open && (
        <div className="fade-in fixed inset-0 z-40 bg-ink/30 lg:hidden" onClick={() => setOpen(false)} aria-hidden />
      )}
      {open && (
        <div
          ref={sheet}
          role="menu"
          aria-label="More"
          className="sheet-up fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 rounded-3xl border border-white/60 bg-white/90 p-2 shadow-lift backdrop-blur-md lg:hidden"
        >
          {MORE.map((m) => (
            <Link
              key={m.href}
              role="menuitem"
              href={m.href}
              onClick={() => setOpen(false)}
              className="flex min-h-12 items-center gap-3 rounded-2xl px-4 text-base font-medium hover:bg-paper"
            >
              <m.icon className="size-5 text-ink-soft" strokeWidth={1.75} aria-hidden />
              {m.label}
            </Link>
          ))}
          <button
            type="button"
            role="menuitem"
            onClick={() => signOut(router)}
            className="flex min-h-12 w-full items-center gap-3 rounded-2xl px-4 text-base font-medium hover:bg-paper"
          >
            <LogOut className="size-5 text-ink-soft" strokeWidth={1.75} aria-hidden />
            Sign out
          </button>
        </div>
      )}
      <nav
        id="app-bottom-nav"
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line/70 bg-white/80 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
      >
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {MAIN.map((l) => {
            const active = isActive(path, l.match);
            return (
              <li key={l.href} className="[animation:none]">
                <Link
                  href={l.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-16 flex-col items-center justify-center gap-1 text-[12px] font-medium transition-transform duration-150 active:scale-90 ${active ? "text-brand" : "text-ink-soft"}`}
                >
                  <span className={`grid h-8 w-14 place-items-center rounded-full transition-colors duration-300 ${active ? "tab-pop bg-brand-soft" : ""}`}>
                    <l.icon className="size-[22px]" strokeWidth={active ? 2.25 : 1.75} aria-hidden />
                  </span>
                  {l.label}
                </Link>
              </li>
            );
          })}
          <li className="[animation:none]">
            <button
              type="button"
              aria-expanded={open}
              aria-haspopup="menu"
              onClick={() => setOpen((o) => !o)}
              className={`flex h-16 w-full flex-col items-center justify-center gap-1 text-[12px] font-medium transition-transform duration-150 active:scale-90 ${open || moreActive ? "text-brand" : "text-ink-soft"}`}
            >
              <span className={`grid h-8 w-14 place-items-center rounded-full transition-colors duration-300 ${open || moreActive ? "bg-brand-soft" : ""}`}>
                <Ellipsis className={`size-[22px] transition-transform duration-300 ${open ? "rotate-90" : ""}`} strokeWidth={1.75} aria-hidden />
              </span>
              More
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}
