import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { env } from "@/lib/env";
import { localPath, verifyLocal } from "@/lib/storage";

const TYPES: Record<string, string> = { mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", jpg: "image/jpeg", srt: "text/plain" };

/** Serves a stored file with Range support so video can seek (local storage driver only). */
export async function GET(req: Request) {
  if (env.STORAGE_DRIVER !== "local") return new Response("Not found", { status: 404 });
  const fields = verifyLocal(new URL(req.url).searchParams);
  if (!fields) return new Response("Invalid or expired link", { status: 403 });

  let file: string;
  let size: number;
  try {
    file = localPath(fields.key);
    size = (await stat(file)).size;
  } catch {
    return new Response("Not found", { status: 404 });
  }

  const ext = fields.key.split(".").pop()?.toLowerCase() ?? "";
  const headers = new Headers({
    "Content-Type": TYPES[ext] ?? "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
  });
  if (fields.dl) headers.set("Content-Disposition", `attachment; filename="${fields.dl.replace(/[^\w.\- ]/g, "")}"`);

  const range = req.headers.get("range");
  const match = range?.match(/^bytes=(\d*)-(\d*)$/);
  if (match && (match[1] || match[2])) {
    let start = match[1] ? Number(match[1]) : size - Number(match[2]);
    let end = match[1] && match[2] ? Number(match[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(end, size - 1);
    if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
    headers.set("Content-Length", String(end - start + 1));
    const body = Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream;
    return new Response(body, { status: 206, headers });
  }

  headers.set("Content-Length", String(size));
  return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, { status: 200, headers });
}
