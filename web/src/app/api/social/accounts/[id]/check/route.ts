import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { socialAccounts } from "@/db/schema";
import { HttpError, route } from "@/lib/api";
import { enqueue } from "@/lib/jobs";

type Ctx = { params: Promise<{ id: string }> };

/** "Check now": the worker tests the connection straight away. */
export const POST = route<Ctx>(async (_req, user, { params }) => {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Account not found.");
  const acct = await db.query.socialAccounts.findFirst({ where: and(eq(socialAccounts.id, id), eq(socialAccounts.userId, user.id)) });
  if (!acct) throw new HttpError(404, "Account not found.");
  await enqueue("check_accounts", { accountId: acct.id });
  return NextResponse.json({ ok: true });
});
