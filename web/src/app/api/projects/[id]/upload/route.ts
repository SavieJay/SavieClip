import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpError, ownedProject, parseBody, route } from "@/lib/api";
import { PART_SIZE, storage } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

async function uploadingProject(userId: string, id: string) {
  const project = await ownedProject(userId, id);
  if (project.status !== "uploading" || !project.uploadId) throw new HttpError(409, "This upload has already finished.");
  return project as typeof project & { uploadId: string };
}

/** Which parts are already stored: lets an interrupted upload carry on where it stopped. */
export const GET = route<Ctx>(async (_req, user, { params }) => {
  const project = await uploadingProject(user.id, (await params).id);
  const parts = await storage().listParts(project.sourceKey, project.uploadId);
  return NextResponse.json({ partSize: PART_SIZE, size: project.sourceSize, parts });
});

const body = z.object({ partNumbers: z.array(z.number().int().min(1).max(10_000)).min(1).max(50) });

/** Signed URLs the browser uploads parts to directly. */
export const POST = route<Ctx>(async (req, user, { params }) => {
  const project = await uploadingProject(user.id, (await params).id);
  const { partNumbers } = await parseBody(req, body);
  const store = storage();
  const urls = await Promise.all(partNumbers.map((n) => store.partUrl(project.sourceKey, project.uploadId, n)));
  return NextResponse.json({ urls: Object.fromEntries(partNumbers.map((n, i) => [n, urls[i]])) });
});
