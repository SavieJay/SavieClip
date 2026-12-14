import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { parseBody, route } from "@/lib/api";
import { uploadsOpen } from "@/lib/env";
import { CONTENT_TYPES, LANGUAGES, ids } from "@/lib/options";
import { PART_SIZE, storage } from "@/lib/storage";

const MAX_BYTES = 20 * 1024 ** 3; // 20 GB

const body = z.object({
  title: z.string().trim().min(1, "Give the project a title.").max(140),
  filename: z.string().min(1).max(255),
  size: z.number().int().positive().max(MAX_BYTES, "That file is over 20 GB."),
  contentType: z.string().max(100),
  language: z.enum(ids(LANGUAGES)),
  kind: z.enum(ids(CONTENT_TYPES)),
});

const EXTENSIONS = new Set(["mp4", "mov", "m4v", "webm", "mkv", "avi"]);

/** Starts a project and a resumable upload for its video. */
export const POST = route(async (req, user) => {
  if (!uploadsOpen) {
    return NextResponse.json({ error: "Uploads open soon. We're finishing setting up video storage." }, { status: 503 });
  }
  const input = await parseBody(req, body);
  const ext = input.filename.split(".").pop()?.toLowerCase() ?? "";
  if (!EXTENSIONS.has(ext) && !input.contentType.startsWith("video/")) {
    return NextResponse.json({ error: "Please choose a video file (MP4, MOV, WEBM or MKV)." }, { status: 400 });
  }
  const id = crypto.randomUUID();
  const key = `users/${user.id}/projects/${id}/source.${EXTENSIONS.has(ext) ? ext : "mp4"}`;
  const uploadId = await storage().createMultipart(key, input.contentType || "video/mp4");
  await db.insert(projects).values({
    id,
    userId: user.id,
    title: input.title,
    language: input.language,
    contentType: input.kind,
    sourceKey: key,
    sourceFilename: input.filename,
    sourceSize: input.size,
    uploadId,
    status: "uploading",
  });
  return NextResponse.json({ projectId: id, partSize: PART_SIZE, partCount: Math.ceil(input.size / PART_SIZE) });
});
