import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { socialAccounts } from "@/db/schema";
import { HttpError, route } from "@/lib/api";

type Ctx = { params: Promise<{ id: string }> };

/** Disconnects an account. Its scheduled posts go with it (the page says so before asking). */
export const DELETE = route<Ctx>(async (_req, user, { params }) => {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Account not found.");
  const gone = await db
    .delete(socialAccounts)
    .where(and(eq(socialAccounts.id, id), eq(socialAccounts.userId, user.id)))
    .returning({ id: socialAccounts.id });
  if (!gone.length) throw new HttpError(404, "Account not found.");
  return NextResponse.json({ ok: true });
});
