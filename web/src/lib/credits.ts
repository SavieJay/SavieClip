import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { creditLedger } from "@/db/schema";

/** Export allowance left, in seconds. */
export async function creditBalance(userId: string): Promise<number> {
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
