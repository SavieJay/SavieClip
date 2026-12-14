import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { profiles } from "@/db/schema";
import { parseBody, route } from "@/lib/api";
import { LANGUAGES, ids } from "@/lib/options";

const body = z.object({
  currency: z.enum(["NGN", "USD"]).optional(),
  defaultLanguage: z.enum(ids(LANGUAGES)).optional(),
  vocabulary: z.string().max(5000, "Keep the word list under 5,000 characters.").optional(),
  scriptureCards: z.boolean().optional(),
  scriptureTranslation: z.enum(["KJV", "BSB"]).optional(),
  requireApproval: z.boolean().optional(),
  approverName: z.string().trim().max(80).optional(),
});

export const PATCH = route(async (req, user) => {
  const input = await parseBody(req, body);
  if (input.vocabulary !== undefined) {
    input.vocabulary = input.vocabulary
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .join("\n");
  }
  await db
    .insert(profiles)
    .values({ userId: user.id, ...input })
    .onConflictDoUpdate({ target: profiles.userId, set: input });
  return NextResponse.json({ ok: true });
});
