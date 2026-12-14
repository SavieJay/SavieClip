import { eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { creditLedger, exportsTable } from "@/db/schema";
import { HttpError, ownedClip, parseBody, route } from "@/lib/api";
import { activePlan, ensureFreeTopUp } from "@/lib/billing/core";
import { exportCost } from "@/lib/credits";
import { enqueue } from "@/lib/jobs";
import { ASPECTS, CAPTION_STYLES, ids } from "@/lib/options";

type Ctx = { params: Promise<{ id: string }> };

const body = z.object({
  aspect: z.enum(ids(ASPECTS)),
  captionStyle: z.enum(ids(CAPTION_STYLES)),
});

/**
 * Exporting is the only step that uses allowance. The charge and the queued job are written
 * in one transaction; if the render later fails, the worker refunds the charge automatically.
 */
export const POST = route<Ctx>(async (req, user, { params }) => {
  const { clip, project } = await ownedClip(user.id, (await params).id);
  if (project.status !== "ready") throw new HttpError(409, "This video is still processing.");
  const input = await parseBody(req, body);
  const cost = exportCost(clip.startSec, clip.endSec);
  await ensureFreeTopUp(user.id);

  const exportId = await db.transaction(async (tx) => {
    // One export at a time per user, so two quick clicks can't spend the same allowance twice.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${user.id}))`);
    const [{ balance }] = await tx
      .select({ balance: sql<number>`coalesce(sum(${creditLedger.delta}), 0)::int` })
      .from(creditLedger)
      .where(eq(creditLedger.userId, user.id));
    if (balance < cost) {
      throw new HttpError(
        402,
        `This clip needs ${Math.ceil(cost / 60)} export minute(s) and you have ${Math.floor(balance / 60)} left.`,
      );
    }
    const { plan } = await activePlan(user.id, tx);
    const [row] = await tx
      .insert(exportsTable)
      .values({
        clipId: clip.id,
        userId: user.id,
        aspect: input.aspect,
        captionStyle: input.captionStyle,
        watermark: plan === "free",
        creditsCharged: cost,
      })
      .returning({ id: exportsTable.id });
    await tx.insert(creditLedger).values({ userId: user.id, delta: -cost, reason: "export", refId: row.id });
    await enqueue("render_export", { exportId: row.id }, { tx });
    return row.id;
  });

  return NextResponse.json({ exportId });
});
