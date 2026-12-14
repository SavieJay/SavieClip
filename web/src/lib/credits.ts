import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { creditLedger } from "@/db/schema";
import { ensureFreeTopUp } from "./billing/core";

/** Export allowance left, in seconds. Applies the monthly free top-up first, if one is due. */
export async function creditBalance(userId: string): Promise<number> {
  await ensureFreeTopUp(userId);
  const [row] = await db
    .select({ balance: sql<number>`coalesce(sum(${creditLedger.delta}), 0)::int` })
    .from(creditLedger)
    .where(eq(creditLedger.userId, userId));
  return row?.balance ?? 0;
}

/** Seconds charged for exporting a clip: its length, rounded up to the next whole second. */
export function exportCost(startSec: number, endSec: number): number {
  return Math.max(1, Math.ceil(endSec - startSec));
}
