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
