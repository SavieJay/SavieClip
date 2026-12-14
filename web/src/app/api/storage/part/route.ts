import { env } from "@/lib/env";
import { verifyLocal, writeLocalPart } from "@/lib/storage";

/** Receives one upload part (local storage driver only). The URL is signed by storage().partUrl(). */
export async function PUT(req: Request) {
  if (env.STORAGE_DRIVER !== "local") return new Response("Not found", { status: 404 });
  const fields = verifyLocal(new URL(req.url).searchParams);
  if (!fields || !req.body) return new Response("Invalid or expired link", { status: 403 });
  const n = Number(fields.n);
  if (!Number.isInteger(n) || n < 1 || n > 10_000) return new Response("Bad part number", { status: 400 });
  const { etag } = await writeLocalPart(fields.uploadId, n, req.body);
  return new Response(null, { status: 200, headers: { ETag: etag, "Access-Control-Expose-Headers": "ETag" } });
}
