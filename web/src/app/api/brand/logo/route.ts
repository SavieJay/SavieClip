import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { brandKits } from "@/db/schema";
import { HttpError, route } from "@/lib/api";
import { MAX_LOGO_BYTES, sniffImage } from "@/lib/brand";
import { refreshUserPreviews } from "@/lib/previews";
import { storage } from "@/lib/storage";

async function currentKey(userId: string) {
  const row = await db.query.brandKits.findFirst({ where: eq(brandKits.userId, userId), columns: { logoKey: true } });
  return row?.logoKey ?? null;
}

/** Body: the image file itself. */
export const POST = route(async (req, user) => {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_LOGO_BYTES) throw new HttpError(413, "Logos can be up to 2 MB.");
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length === 0) throw new HttpError(400, "Choose an image file.");
  if (bytes.length > MAX_LOGO_BYTES) throw new HttpError(413, "Logos can be up to 2 MB.");
  const kind = sniffImage(bytes);
  if (!kind) throw new HttpError(400, "Logos must be PNG, JPEG or WebP. A PNG with a transparent background looks best.");

  const previous = await currentKey(user.id);
  // A new name each time, so no browser or CDN shows the old logo from its cache.
  const key = `users/${user.id}/brand/logo-${randomUUID()}.${kind.ext}`;
  await storage().putObject(key, bytes, kind.type);
  await db
    .insert(brandKits)
    .values({ userId: user.id, logoKey: key })
    .onConflictDoUpdate({ target: brandKits.userId, set: { logoKey: key, updatedAt: new Date() } });
  if (previous) await storage().deleteObject(previous).catch(() => {});
  await refreshUserPreviews(user.id);
  return NextResponse.json({ ok: true, logoUrl: await storage().readUrl(key) });
});

export const DELETE = route(async (_req, user) => {
  const previous = await currentKey(user.id);
  if (!previous) return NextResponse.json({ ok: true });
  await db.update(brandKits).set({ logoKey: null, updatedAt: new Date() }).where(eq(brandKits.userId, user.id));
  await storage().deleteObject(previous).catch(() => {});
  await refreshUserPreviews(user.id);
  return NextResponse.json({ ok: true });
});
