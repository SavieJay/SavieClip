import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpError, ownedProject, parseBody, route } from "@/lib/api";
import { enqueue } from "@/lib/jobs";
import { db } from "@/db";
import { chapters, projects } from "@/db/schema";
import { and, eq } from "drizzle-orm";

type Ctx = { params: Promise<{ id: string }> };

const body = z.object({
  focus: z.string().trim().max(200).default(""),
  /** Look only inside this chapter (its idx). */
  chapter: z.number().int().min(0).max(500).optional(),
});

/**
 * "Find me a clip about…" (or, with an empty focus, "find more clips", optionally within one chapter).
 * Free: no allowance used.
 */
export const POST = route<Ctx>(async (req, user, { params }) => {
  const project = await ownedProject(user.id, (await params).id);
  if (project.status !== "ready") throw new HttpError(409, "Wait for this video to finish processing first.");
  const { focus, chapter } = await parseBody(req, body);
  let where = "";
  if (chapter !== undefined) {
    const found = await db.query.chapters.findFirst({
      where: and(eq(chapters.projectId, project.id), eq(chapters.idx, chapter)),
      columns: { title: true },
    });
    if (!found) throw new HttpError(404, "Chapter not found.");
    where = ` in "${found.title}"`;
  }
  await db
    .update(projects)
    .set({ statusDetail: focus ? `Searching for "${focus}"` : `Finding more moments${where}` })
    .where(eq(projects.id, project.id));
  await enqueue("pick_clips", { projectId: project.id, focus, ...(chapter !== undefined ? { chapter } : {}) });
  return NextResponse.json({ ok: true });
});
