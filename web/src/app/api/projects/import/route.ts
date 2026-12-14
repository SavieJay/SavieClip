import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { parseBody, route } from "@/lib/api";
import { uploadsOpen } from "@/lib/env";
import { checkImportLink, titleFromLink } from "@/lib/import-link";
import { enqueue } from "@/lib/jobs";
import { CONTENT_TYPES, LANGUAGES, ids } from "@/lib/options";

const body = z.object({
  url: z.string().trim().min(1, "Paste a link to the video.").max(2000),
  title: z.string().trim().max(140).optional(),
  language: z.enum(ids(LANGUAGES)),
  kind: z.enum(ids(CONTENT_TYPES)),
});

/** Starts a project from a Google Drive, Dropbox or direct video link. The worker downloads it. */
export const POST = route(async (req, user) => {
  if (!uploadsOpen) {
    return NextResponse.json({ error: "Uploads open soon. We're finishing setting up video storage." }, { status: 503 });
  }
  const input = await parseBody(req, body);
  const link = checkImportLink(input.url, { allowHttp: process.env.IMPORT_ALLOW_PRIVATE_HOSTS === "1" });
  if (!link.ok) return NextResponse.json({ error: link.error }, { status: 400 });

  const id = crypto.randomUUID();
  const ext = link.filename.split(".").pop()?.toLowerCase() ?? "mp4";
  await db.transaction(async (tx) => {
    await tx.insert(projects).values({
      id,
      userId: user.id,
      title: input.title || titleFromLink(link.filename, link.source),
      language: input.language,
      contentType: input.kind,
      sourceKey: `users/${user.id}/projects/${id}/source.${ext}`,
      sourceFilename: link.filename,
      sourceSize: 0,
      sourceUrl: input.url.trim(),
      status: "queued",
      statusDetail: `Waiting to copy from ${link.source}`,
    });
    await enqueue("process_project", { projectId: id }, { tx });
  });
  return NextResponse.json({ projectId: id });
});
