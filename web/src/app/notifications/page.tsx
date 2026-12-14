import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { AppHeader } from "@/components/app-header";
import { MarkRead } from "@/components/mark-read";
import { requireUser } from "@/lib/auth";
import { creditBalance } from "@/lib/credits";

export const metadata: Metadata = { title: "Notifications" };

const TONE: Record<string, string> = {
  post_failed: "bg-red-500",
  account_reconnect: "bg-red-500",
  account_expiring: "bg-amber-500",
  post_published: "bg-emerald-500",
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
        <h1 className="font-display text-3xl font-extrabold tracking-tight">Notifications</h1>
        {rows.length === 0 && <p className="card p-4 mt-6 text-sm text-ink-soft">Nothing yet. We&apos;ll tell you here when posts go out or need a hand.</p>}
        <ul className="mt-6 space-y-2">
          {rows.map((n) => {
            const external = n.link?.startsWith("http");
            const inner = (
              <>
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${TONE[n.kind] ?? "bg-line"}`} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className={`block text-sm ${n.readAt ? "" : "font-semibold"}`}>{n.title}</span>
                  <span className="block text-sm text-ink-soft">{n.body}</span>
                  <span className="mt-1 block text-xs text-ink-soft">
                    {n.createdAt.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC
                  </span>
                </span>
              </>
            );
            const cls = "card p-4 flex gap-3 hover:ring-ink/30";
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
