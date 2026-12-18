import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { AlertTriangle, Bell, CheckCircle2, Clock, Info, XCircle } from "lucide-react";
import Link from "next/link";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { AppHeader } from "@/components/app-header";
import { MarkRead } from "@/components/mark-read";
import { EmptyState, PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";
import { creditBalance } from "@/lib/credits";

export const metadata: Metadata = { title: "Notifications" };

const TONE: Record<string, [string, typeof Info]> = {
  post_failed: ["bg-bad/10 text-bad", XCircle],
  account_reconnect: ["bg-bad/10 text-bad", AlertTriangle],
  account_expiring: ["bg-warn/10 text-warn", Clock],
  post_published: ["bg-ok/10 text-ok", CheckCircle2],
  clip_approved: ["bg-ok/10 text-ok", CheckCircle2],
  clip_changes_requested: ["bg-warn/10 text-warn", AlertTriangle],
};

export default async function Notifications() {
  const user = await requireUser();
  const [balance, rows] = await Promise.all([
    creditBalance(user.id),
    db.select().from(notifications).where(eq(notifications.userId, user.id)).orderBy(desc(notifications.createdAt)).limit(50),
  ]);
  const unread = rows.filter((r) => !r.readAt).length;
  return (
    <>
      <AppHeader minutesLeft={Math.floor(balance / 60)} />
      <MarkRead unread={unread} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10">
        <PageHeader title="Notifications" intro={unread > 0 ? `${unread} new` : "You're all caught up."} />
        {rows.length === 0 && (
          <div className="mt-8">
            <EmptyState icon={<Bell className="size-6" />} title="Nothing yet">
              We&apos;ll tell you here when posts go out or need a hand.
            </EmptyState>
          </div>
        )}
        <ul className="mt-8 space-y-2.5">
          {rows.map((n) => {
            const external = n.link?.startsWith("http");
            const [tone, Icon] = TONE[n.kind] ?? ["bg-paper text-ink-soft", Info];
            const inner = (
              <>
                <span className={`grid size-10 shrink-0 place-items-center rounded-xl transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110 ${tone}`} aria-hidden>
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`flex items-center gap-2 text-base ${n.readAt ? "font-medium" : "font-semibold"}`}>
                    {n.title}
                    {!n.readAt && (
                      <span className="relative flex size-2" role="img" aria-label="New">
                        <span className="live-ping absolute inline-flex size-full rounded-full bg-brand opacity-70" />
                        <span className="relative inline-flex size-2 rounded-full bg-brand" />
                      </span>
                    )}
                  </span>
                  <span className="block text-sm text-ink-soft">{n.body}</span>
                  <span className="mt-1.5 block text-sm text-ink-soft">
                    {n.createdAt.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC
                  </span>
                </span>
              </>
            );
            const cls = `card group flex gap-3.5 p-4 transition duration-300 hover:-translate-y-0.5 hover:shadow-lift ${n.link ? "tile" : ""} ${n.readAt ? "" : "ring-1 ring-brand/20"}`;
            return (
              <li key={n.id}>
                {n.link ? (
                  external ? (
                    <a href={n.link} target="_blank" rel="noreferrer" className={cls}>{inner}</a>
                  ) : (
                    <Link href={n.link} className={cls}>{inner}</Link>
                  )
                ) : (
                  <div className={cls}>{inner}</div>
                )}
              </li>
            );
          })}
        </ul>
      </main>
    </>
  );
}
