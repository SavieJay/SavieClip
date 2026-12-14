# Layouts

- `app/layout.tsx`: root HTML, fonts (next/font), body classes.
- `app-header.tsx`: signed-in app shell: desktop left sidebar (logo, nav, minutes left) and mobile top bar + bottom tab bar.
- `nav-links.tsx`: the sidebar and bottom-bar navigation items with active state.
- `auth-layout.tsx`: split layout for login/signup.

### `web/src/app/layout.tsx`

```tsx
import type { Metadata } from "next";
import { Outfit, Rubik } from "next/font/google";
import "./globals.css";

// Outfit for headings, Rubik for text. latin-ext covers Yoruba, Igbo and Hausa letters.
const heading = Outfit({ variable: "--font-heading", subsets: ["latin", "latin-ext"], weight: ["600", "700", "800"] });
const body = Rubik({ variable: "--font-body", subsets: ["latin", "latin-ext"], weight: ["400", "500", "600"] });

export const metadata: Metadata = {
  title: { default: "SavieClip: long videos into short clips", template: "%s · SavieClip" },
  description:
    "Turn sermons, podcasts and livestreams into captioned short clips. Every pick comes with a reason, and you only pay for what you export.",
};

export const viewport = { themeColor: "#f5f5f4" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${heading.variable} ${body.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
```

### `web/src/components/app-header.tsx`

```tsx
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
      className="flex items-center gap-2 rounded-2xl bg-ink px-4 py-3 text-white transition-colors duration-200 hover:bg-ink/85"
    >
      <Sparkles className="size-4 text-glow" strokeWidth={2} aria-hidden />
      <span className="text-sm">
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

      <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur lg:hidden">
        <div className="flex h-14 items-center justify-between px-4">
          <Logo href="/dashboard" />
          <div className="flex items-center gap-2">
            {minutesLeft !== undefined && (
              <Link href="/billing" className="chip min-h-11 bg-paper px-3.5 text-ink ring-1 ring-line" aria-label={`${minutesLeft} export minutes left`}>
                <Sparkles className="size-3.5 text-brand" aria-hidden />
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
```

### `web/src/components/nav-links.tsx`

```tsx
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
        className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors duration-200 ${
          active ? "bg-ink text-white" : "text-ink-soft hover:bg-paper hover:text-ink"
        }`}
      >
        <l.icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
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
        <div className="fixed inset-0 z-40 bg-ink/30 lg:hidden" onClick={() => setOpen(false)} aria-hidden />
      )}
      {open && (
        <div
          ref={sheet}
          role="menu"
          aria-label="More"
          className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 rounded-3xl border border-line bg-white p-2 shadow-lift lg:hidden"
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
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {MAIN.map((l) => {
            const active = isActive(path, l.match);
            return (
              <li key={l.href}>
                <Link
                  href={l.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-16 flex-col items-center justify-center gap-1 text-[12px] font-medium ${active ? "text-brand" : "text-ink-soft"}`}
                >
                  <l.icon className="size-[22px]" strokeWidth={active ? 2.25 : 1.75} aria-hidden />
                  {l.label}
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              aria-expanded={open}
              aria-haspopup="menu"
              onClick={() => setOpen((o) => !o)}
              className={`flex h-16 w-full flex-col items-center justify-center gap-1 text-[12px] font-medium ${open || moreActive ? "text-brand" : "text-ink-soft"}`}
            >
              <Ellipsis className="size-[22px]" strokeWidth={1.75} aria-hidden />
              More
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}
```

### `web/src/components/auth-layout.tsx`

```tsx
import { Check } from "lucide-react";
import { Logo } from "./logo";

/** Sign-up and log-in: the form on the left, what you get on the right (desktop only). */
export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid flex-1 lg:grid-cols-2">
      <div className="flex flex-col px-5 py-6 sm:px-10">
        <Logo />
        <div className="flex flex-1 items-center justify-center py-10">{children}</div>
      </div>
      <aside className="relative hidden overflow-hidden bg-ink p-12 text-white lg:flex lg:flex-col lg:justify-end">
        <div aria-hidden className="absolute -right-24 -top-24 size-96 rounded-full bg-flame" />
        <div aria-hidden className="absolute right-40 top-56 size-24 rounded-full bg-glow" />
        <div className="relative max-w-md">
          <p className="font-display text-4xl font-extrabold leading-tight tracking-tight">One long video in. A week of clips out.</p>
          <ul className="mt-8 space-y-3 text-white/85">
            {[
              "15 export minutes free, no card",
              "See why every clip was picked",
              "Failed exports refund themselves",
              "Cancel in one click, keep your minutes",
            ].map((t) => (
              <li key={t} className="flex gap-3">
                <Check className="mt-0.5 size-5 shrink-0 text-glow" aria-hidden /> {t}
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </main>
  );
}
```

