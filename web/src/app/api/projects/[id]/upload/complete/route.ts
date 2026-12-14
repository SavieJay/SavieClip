import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { HttpError, ownedProject, parseBody, route } from "@/lib/api";
import { enqueue } from "@/lib/jobs";
import { storage } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

const body = z.object({
  parts: z.array(z.object({ partNumber: z.number().int().min(1), etag: z.string().min(1) })).min(1).max(10_000),
});

/** Joins the uploaded parts into one file and queues the video for processing. */
export const POST = route<Ctx>(async (req, user, { params }) => {
  const project = await ownedProject(user.id, (await params).id);
  if (project.status !== "uploading" || !project.uploadId) throw new HttpError(409, "This upload has already finished.");
  const { parts } = await parseBody(req, body);

  const stored = await storage().listParts(project.sourceKey, project.uploadId);
  const storedBytes = stored.reduce((sum, p) => sum + p.size, 0);
  if (stored.length !== parts.length || storedBytes !== project.sourceSize) {
    throw new HttpError(409, "Some of the file is still missing. Keep this page open and the upload will continue.");
  }

  await storage().completeMultipart(project.sourceKey, project.uploadId, parts);
  await db.transaction(async (tx) => {
    const updated = await tx
      .update(projects)
      .set({ status: "queued", statusDetail: "Waiting to start", uploadId: null })
      .where(and(eq(projects.id, project.id), eq(projects.status, "uploading")))
      .returning({ id: projects.id });
    if (updated.length) await enqueue("process_project", { projectId: project.id }, { tx });
  });
  return NextResponse.json({ ok: true });
});
