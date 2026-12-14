import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { clips, exportsTable, posts, socialAccounts } from "@/db/schema";
import { HttpError } from "@/lib/api";
import { assertApproved } from "@/lib/approval";
import { enqueue, type Tx } from "@/lib/jobs";
import { captionProblems, PLATFORMS } from "./platforms";

/*
 * Scheduling rules. The worker posts each one at its time (publish_post). Every change bumps the
 * post's version and queues a fresh job, so a job queued for an old time or caption does nothing.
 */

export const PUBLISH_MAX_ATTEMPTS = 6;
const LATE_GRACE_MS = 5 * 60_000; // "now" from a slow form still counts as now
const MAX_AHEAD_MS = 366 * 864e5;
const UUID = /^[0-9a-f-]{36}$/i;

export type ScheduleInput = {
  exportId: string;
  accountIds: string[];
  caption: string;
  title?: string | null;
  scheduledAt: Date;
};

function checkTime(at: Date, now = Date.now()): Date {
  if (Number.isNaN(at.getTime())) throw new HttpError(400, "Pick a date and time.");
  if (at.getTime() < now - LATE_GRACE_MS) throw new HttpError(400, "That time has already passed. Pick a time in the future.");
  if (at.getTime() > now + MAX_AHEAD_MS) throw new HttpError(400, "Posts can be scheduled up to a year ahead.");
  return at.getTime() < now ? new Date(now) : at;
}

async function queue(tx: Tx, postId: string, version: number, at: Date) {
  await enqueue("publish_post", { postId, version }, { tx, runAfter: at, maxAttempts: PUBLISH_MAX_ATTEMPTS });
}

export async function schedulePosts(userId: string, input: ScheduleInput) {
  const caption = input.caption.trim();
  const at = checkTime(input.scheduledAt);
  const ids = [...new Set(input.accountIds)];
  if (ids.length === 0) throw new HttpError(400, "Choose at least one account.");
  if (!UUID.test(input.exportId) || ids.some((id) => !UUID.test(id))) throw new HttpError(404, "Not found.");

  const [exp] = await db
    .select({
      exp: exportsTable,
      title: clips.title,
      clip: { approvalStatus: clips.approvalStatus, approvalRev: clips.approvalRev, previewRev: clips.previewRev },
    })
    .from(exportsTable)
    .innerJoin(clips, eq(exportsTable.clipId, clips.id))
    .where(and(eq(exportsTable.id, input.exportId), eq(exportsTable.userId, userId)));
  if (!exp) throw new HttpError(404, "Export not found.");
  if (exp.exp.status !== "done") throw new HttpError(400, "This export is still rendering. Schedule it once it's ready.");
  await assertApproved(userId, exp.clip);

  const accounts = await db
    .select()
    .from(socialAccounts)
    .where(and(eq(socialAccounts.userId, userId), inArray(socialAccounts.id, ids)));
  if (accounts.length !== ids.length) throw new HttpError(404, "Account not found.");
  const broken = accounts.filter((a) => a.status === "needs_reconnect");
  if (broken.length) throw new HttpError(400, `Reconnect ${broken.map((a) => a.name).join(", ")} first: posts there would fail.`);

  const problems = captionProblems(caption, accounts.map((a) => a.platform));
  if (problems.length) throw new HttpError(400, problems.join(" "));
  const title = (input.title?.trim() || exp.title).slice(0, 100);

  // The same clip going to the same account twice is almost always a mistake.
  const dupes = await db
    .select({ name: socialAccounts.name })
    .from(posts)
    .innerJoin(socialAccounts, eq(posts.accountId, socialAccounts.id))
    .where(and(eq(posts.exportId, exp.exp.id), inArray(posts.accountId, ids), inArray(posts.status, ["scheduled", "publishing", "published"])));
  if (dupes.length) throw new HttpError(409, `This video is already scheduled or posted on ${dupes.map((d) => d.name).join(", ")}.`);

  return db.transaction(async (tx) => {
    const rows = await tx
      .insert(posts)
      .values(
        accounts.map((a) => ({
          userId,
          exportId: exp.exp.id,
          accountId: a.id,
          caption,
          title: PLATFORMS[a.platform].title ? title : null,
          scheduledAt: at,
        })),
      )
      .returning();
    for (const p of rows) await queue(tx, p.id, p.version, at);
    return rows;
  });
}

async function ownedPost(userId: string, id: string) {
  if (!UUID.test(id)) throw new HttpError(404, "Post not found.");
  const [row] = await db
    .select({ post: posts, account: socialAccounts })
    .from(posts)
    .innerJoin(socialAccounts, eq(posts.accountId, socialAccounts.id))
    .where(and(eq(posts.id, id), eq(posts.userId, userId)));
  if (!row) throw new HttpError(404, "Post not found.");
  return row;
}

/** Moves, edits or retries a post. Failed posts go back into the queue (that's "retry"). */
export async function updatePost(userId: string, id: string, change: { scheduledAt?: Date; caption?: string; title?: string | null }) {
  const { post, account } = await ownedPost(userId, id);
  if (post.status === "published") throw new HttpError(400, "This post is already live. Edit it on the platform.");
  if (post.status === "publishing") throw new HttpError(409, "This post is uploading right now.");
  if (post.status === "canceled") throw new HttpError(400, "This post was cancelled. Schedule the clip again instead.");
  if (account.status === "needs_reconnect") throw new HttpError(400, `Reconnect ${account.name} first.`);

  const caption = change.caption?.trim() ?? post.caption;
  const problems = captionProblems(caption, [account.platform]);
  if (problems.length) throw new HttpError(400, problems.join(" "));
  const at = change.scheduledAt ? checkTime(change.scheduledAt) : post.status === "failed" ? new Date() : post.scheduledAt;
  const title = change.title !== undefined && PLATFORMS[account.platform].title ? change.title?.trim().slice(0, 100) || post.title : post.title;

  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(posts)
      .set({
        caption,
        title,
        scheduledAt: at,
        status: "scheduled",
        error: null,
        errorKind: null,
        version: sql`${posts.version} + 1`,
        updatedAt: new Date(),
      })
      // Guards against the worker claiming it between our read and this write.
      .where(and(eq(posts.id, post.id), eq(posts.version, post.version), inArray(posts.status, ["scheduled", "failed"])))
      .returning();
    if (!row) throw new HttpError(409, "This post just changed. Refresh and try again.");
    await queue(tx, row.id, row.version, at);
    return row;
  });
}

export async function cancelPost(userId: string, id: string) {
  const { post } = await ownedPost(userId, id);
  if (post.status !== "scheduled" && post.status !== "failed") {
    throw new HttpError(400, post.status === "publishing" ? "This post is uploading right now." : "This post can't be cancelled.");
  }
  const [row] = await db
    .update(posts)
    .set({ status: "canceled", version: sql`${posts.version} + 1`, updatedAt: new Date() })
    .where(and(eq(posts.id, post.id), eq(posts.version, post.version)))
    .returning();
  if (!row) throw new HttpError(409, "This post just changed. Refresh and try again.");
  return row;
}
