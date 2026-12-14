import { NextResponse } from "next/server";
import { db } from "@/db";
import { brandKits } from "@/db/schema";
import { parseBody, route } from "@/lib/api";
import { brandSchema, loadBrand } from "@/lib/brand";
import { refreshUserPreviews } from "@/lib/previews";

export const GET = route(async (_req, user) => NextResponse.json(await loadBrand(user.id)));

export const PUT = route(async (req, user) => {
  const input = await parseBody(req, brandSchema);
  await db
    .insert(brandKits)
    .values({ userId: user.id, ...input })
    .onConflictDoUpdate({ target: brandKits.userId, set: { ...input, updatedAt: new Date() } });
  await refreshUserPreviews(user.id);
  return NextResponse.json({ ok: true });
});
