import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { clips, projects } from "@/db/schema";
import { enqueue } from "./jobs";

/**
 * Something changed how these clips look: bump their revision and queue new previews.
 * The worker publishes a preview only if the revision it rendered is still current,
 * so a burst of edits never leaves an outdated preview showing.
 */
export async function refreshPreviews(clipIds: string[]) {
  if (clipIds.length === 0) return;
  await db.transaction(async (tx) => {
    await tx
      .update(clips)
      .set({ previewRev: sql`${clips.previewRev} + 1`, previewStatus: "pending", updatedAt: new Date() })
      .where(inArray(clips.id, clipIds));
    for (const id of clipIds) await enqueue("render_preview", { clipId: id }, { tx });
  });
}

/** A brand kit change shows on the clips people are working on now, not on years of history. */
export const BRAND_REFRESH_LIMIT = 60;

export async function refreshUserPreviews(userId: string) {
  const rows = await db
    .select({ id: clips.id })
    .from(clips)
    .innerJoin(projects, eq(clips.projectId, projects.id))
    .where(and(eq(projects.userId, userId), eq(clips.deleted, false)))
    .orderBy(desc(projects.createdAt), clips.rank)
    .limit(BRAND_REFRESH_LIMIT);
  await refreshPreviews(rows.map((r) => r.id));
}
