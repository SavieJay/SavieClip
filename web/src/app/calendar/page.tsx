import { and, asc, eq, gte, inArray, ne, or } from "drizzle-orm";
import type { Metadata } from "next";
import { CalendarDays, Link2 } from "lucide-react";
import Link from "next/link";
import { db } from "@/db";
import { clips, exportsTable, posts, socialAccounts } from "@/db/schema";
import { AppHeader } from "@/components/app-header";
import { AutoRefresh } from "@/components/auto-refresh";
import { EmptyState, PageHeader } from "@/components/page-header";
import { CalendarView, type CalendarPost } from "@/components/calendar-view";
import { requireUser } from "@/lib/auth";
import { creditBalance } from "@/lib/credits";

export const metadata: Metadata = { title: "Calendar" };

const daysAgo = (n: number) => new Date(Date.now() - n * 864e5);
/** Refresh while something is posting or about to. */
const needsWatching = (items: CalendarPost[]) =>
  items.some((i) => i.status === "publishing" || (i.status === "scheduled" && Date.parse(i.scheduledAt) < Date.now() + 60_000));

export default async function Calendar({ searchParams }: PageProps<"/calendar">) {
  const user = await requireUser();
  const q = await searchParams;
  const since = daysAgo(30);
  const [balance, rows] = await Promise.all([
    creditBalance(user.id),
    db
      .select({ post: posts, account: socialAccounts, clipTitle: clips.title, projectId: clips.projectId, aspect: exportsTable.aspect })
      .from(posts)
      .innerJoin(socialAccounts, eq(posts.accountId, socialAccounts.id))
      .innerJoin(exportsTable, eq(posts.exportId, exportsTable.id))
      .innerJoin(clips, eq(exportsTable.clipId, clips.id))
      .where(
        and(
          eq(posts.userId, user.id),
          ne(posts.status, "canceled"),
          or(inArray(posts.status, ["scheduled", "publishing"]), gte(posts.updatedAt, since)),
        ),
      )
      .orderBy(asc(posts.scheduledAt)),
  ]);

  const items: CalendarPost[] = rows.map(({ post, account, clipTitle, projectId, aspect }) => ({
    id: post.id,
    exportId: post.exportId,
    status: post.status,
    caption: post.caption,
    title: post.title,
    scheduledAt: post.scheduledAt.toISOString(),
    publishedAt: post.publishedAt?.toISOString() ?? null,
    error: post.error,
    errorKind: post.errorKind,
    externalUrl: post.externalUrl,
    attempts: post.attempts,
    clipTitle,
    projectId,
    aspect,
    account: { name: account.name, platform: account.platform, status: account.status },
  }));
  const busy = needsWatching(items);

  return (
    <>
      <AppHeader minutesLeft={Math.floor(balance / 60)} />
      {busy && <AutoRefresh seconds={4} />}
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10">
        <PageHeader
          title="Calendar"
          intro="Everything scheduled, posted, or needing a hand. Times are in your time zone."
          actions={<Link href="/accounts" className="btn-ghost btn-sm"><Link2 className="size-4" aria-hidden /> Accounts</Link>}
        />
        {items.length === 0 ? (
          <div className="mt-8">
            <EmptyState icon={<CalendarDays className="size-6" />} title="Nothing scheduled yet">
              Open a project, export a clip, then choose <strong>Post</strong>.
            </EmptyState>
          </div>
        ) : (
          <CalendarView posts={items} focus={typeof q.post === "string" ? q.post : null} />
        )}
      </main>
    </>
  );
}
