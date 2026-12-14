import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { socialAccounts } from "@/db/schema";
import { encryptToken } from "@/lib/token-crypto";
import type { ConnectedAccount } from "./oauth";

/** Saves newly connected accounts; connecting one again refreshes its tokens and clears warnings. */
export async function saveAccounts(userId: string, accounts: ConnectedAccount[]) {
  for (const a of accounts) {
    const values = {
      name: a.name,
      avatarUrl: a.avatarUrl ?? null,
      accessToken: encryptToken(a.accessToken),
      refreshToken: a.refreshToken ? encryptToken(a.refreshToken) : null,
      tokenExpiresAt: a.tokenExpiresAt ?? null,
      refreshExpiresAt: a.refreshExpiresAt ?? null,
      meta: a.meta ?? {},
      status: "ok" as const,
      statusDetail: null,
      lastCheckedAt: new Date(),
    };
    await db
      .insert(socialAccounts)
      .values({ userId, platform: a.platform, externalId: a.externalId, ...values })
      .onConflictDoUpdate({
        target: [socialAccounts.userId, socialAccounts.platform, socialAccounts.externalId],
        set: { ...values, updatedAt: sql`now()` },
      });
  }
}
