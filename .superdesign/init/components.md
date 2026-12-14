# Components

Next.js 16 App Router + React 19 + Tailwind CSS v4. No component library (no shadcn/MUI): primitives are Tailwind `@utility` classes in `web/src/app/globals.css` (`btn`, `btn-primary`, `btn-secondary`, `btn-ghost`, `btn-sm`, `card`, `field`, `label`, `chip`) plus a few small React components. Icons: `lucide-react`.

## CSS primitives (`@utility` in globals.css)

```css
@utility btn {
  @apply inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50;
}

@utility btn-primary {
  @apply btn bg-brand text-white shadow-sm hover:bg-brand-dark;
}

@utility btn-secondary {
  @apply btn bg-ink text-white hover:bg-ink/85;
}

@utility btn-ghost {
  @apply btn border border-line bg-white text-ink hover:border-ink/25 hover:bg-paper;
}

@utility btn-sm {
  @apply min-h-10 px-4 py-2 text-sm;
}

@utility card {
  @apply rounded-3xl border border-line bg-white shadow-card;
}

@utility tile {
  @apply rounded-3xl border border-line bg-white shadow-card transition duration-200 hover:-translate-y-0.5 hover:shadow-lift;
}

@utility field {
  @apply min-h-11 w-full rounded-[14px] border border-line bg-white px-3.5 py-2.5 text-base outline-none transition-colors duration-200 placeholder:text-ink-soft/70 focus:border-brand focus:ring-4 focus:ring-brand/15 sm:text-sm;
}

@utility label {
  @apply mb-1.5 block text-sm font-medium text-ink;
}

@utility eyebrow {
  @apply text-xs font-semibold tracking-[0.12em] text-ink-soft uppercase;
}

@utility chip {
  @apply inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold;
}

@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@utility rise {
  animation: rise 450ms cubic-bezier(0.2, 0.7, 0.2, 1) both;
}

/* Room for the app frame (components/app-header.tsx). */
@media (min-width: 1024px) {
  body:has(#app-sidebar) {
    padding-left: 16rem;
  }
}
@media (max-width: 1023.98px) {
  body:has(#app-bottom-nav) {
    padding-bottom: calc(4.5rem + env(safe-area-inset-bottom));
  }
}
```

## React primitives

- **logo**

### `web/src/components/logo.tsx`

```tsx
import Link from "next/link";

export function Logo({ dark = false, href = "/" }: { dark?: boolean; href?: string }) {
  return (
    <Link
      href={href}
      className={`flex min-h-11 items-center gap-2 font-display text-xl font-bold tracking-tight ${dark ? "text-white" : "text-ink"}`}
      aria-label="SavieClip home"
    >
      <span aria-hidden className="relative grid size-8 place-items-center rounded-[10px] bg-flame text-white">
        <svg viewBox="0 0 24 24" className="size-4" fill="currentColor">
          <path d="M8 5.5v13l10-6.5z" />
        </svg>
        <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-glow ring-2 ring-white" />
      </span>
      SavieClip
    </Link>
  );
}
```

- **status-badge**

### `web/src/components/status-badge.tsx`

```tsx
import { AlertCircle, CheckCircle2, Clock, Loader2 } from "lucide-react";

const LABELS: Record<string, [string, string, typeof Clock]> = {
  uploading: ["Uploading", "bg-paper text-ink-soft ring-line", Loader2],
  queued: ["Waiting", "bg-paper text-ink-soft ring-line", Clock],
  importing: ["Copying video", "bg-paper text-ink-soft ring-line", Loader2],
  transcribing: ["Transcribing", "bg-warn/10 text-warn ring-warn/20", Loader2],
  picking: ["Finding clips", "bg-violet-soft text-violet ring-violet/20", Loader2],
  ready: ["Ready", "bg-ok/10 text-ok ring-ok/20", CheckCircle2],
  failed: ["Failed", "bg-bad/10 text-bad ring-bad/20", AlertCircle],
};

/** Status shown with an icon and a word, never by colour alone. */
export function StatusBadge({ status }: { status: string }) {
  const [label, cls, Icon] = LABELS[status] ?? [status, "bg-paper text-ink-soft ring-line", Clock];
  const spinning = Icon === Loader2;
  return (
    <span className={`chip shrink-0 ring-1 ${cls}`}>
      <Icon className={`size-3.5 ${spinning ? "animate-spin motion-reduce:animate-none" : ""}`} aria-hidden />
      {label}
    </span>
  );
}
```

- **page-header**

### `web/src/components/page-header.tsx`

```tsx
import type { ReactNode } from "react";

/** The title block every signed-in page starts with. */
export function PageHeader({ title, intro, actions }: { title: string; intro?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 max-w-2xl">
        <h1 className="font-display text-3xl font-extrabold tracking-tight md:text-4xl">{title}</h1>
        {intro && <p className="mt-2 text-base leading-relaxed text-ink-soft">{intro}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** A friendly empty state with an icon. */
export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-12 text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-brand-soft text-brand" aria-hidden>{icon}</span>
      <p className="mt-4 font-display text-lg font-bold">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-ink-soft">{children}</div>}
    </div>
  );
}
```

- **notification-bell**

### `web/src/components/notification-bell.tsx`

```tsx
import { and, eq, isNull, sql } from "drizzle-orm";
import { Bell } from "lucide-react";
import Link from "next/link";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { getUser } from "@/lib/auth";

export async function NotificationBell() {
  const user = await getUser();
  if (!user) return null;
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)));
  return (
    <Link
      href="/notifications"
      className="relative grid size-11 place-items-center rounded-full text-ink-soft ring-1 ring-line transition-colors duration-200 hover:bg-paper hover:text-ink"
      aria-label={n ? `${n} unread notifications` : "Notifications"}
    >
      <Bell className="size-[18px]" strokeWidth={1.75} aria-hidden />
      {n > 0 && (
        <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1 text-[11px] font-bold text-white">
          {n > 9 ? "9+" : n}
        </span>
      )}
    </Link>
  );
}
```

- **auto-refresh**

### `web/src/components/auto-refresh.tsx`

```tsx
"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-renders the server page every few seconds, e.g. while a payment is being confirmed. */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}
```

- **checkout-button**

### `web/src/components/checkout-button.tsx`

```tsx
"use client";

import { useState } from "react";

/** Starts a checkout and sends the browser to the payment page. */
export function CheckoutButton({
  kind,
  item,
  currency,
  className,
  children,
}: {
  kind: "subscription" | "month_pass" | "pack";
  item: string;
  currency: "NGN" | "USD";
  className?: string;
  children: React.ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/billing/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, item, currency }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.url) {
      window.location.assign(data.url);
      return;
    }
    setBusy(false);
    setError(res.status === 401 ? "Please sign in first." : data.error ?? "Couldn't start the payment. Please try again.");
  }
  return (
    <>
      <button type="button" className={className} onClick={go} disabled={busy}>
        {busy ? "Opening checkout…" : children}
      </button>
      {error && <p className="mt-2 text-sm text-bad" role="alert">{error}</p>}
    </>
  );
}
```

