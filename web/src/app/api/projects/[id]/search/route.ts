import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpError, ownedProject, parseBody, route } from "@/lib/api";
import { enqueue } from "@/lib/jobs";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { eq } from "drizzle-orm";

type Ctx = { params: Promise<{ id: string }> };

const body = z.object({ focus: z.string().trim().max(200) });

/** "Find me a clip about…" (or, with an empty focus, "find more clips"). Free: no allowance used. */
export const POST = route<Ctx>(async (req, user, { params }) => {
  const project = await ownedProject(user.id, (await params).id);
  if (project.status !== "ready") throw new HttpError(409, "Wait for this video to finish processing first.");
  const { focus } = await parseBody(req, body);
  await db
    .update(projects)
    .set({ statusDetail: focus ? `Searching for "${focus}"` : "Finding more moments" })
    .where(eq(projects.id, project.id));
  await enqueue("pick_clips", { projectId: project.id, focus });
  return NextResponse.json({ ok: true });
});
