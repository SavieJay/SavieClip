import { NextResponse } from "next/server";
import { z } from "zod";
import { parseBody, route } from "@/lib/api";
import { schedulePosts } from "@/lib/social/posts";

const body = z.object({
  exportId: z.string(),
  accountIds: z.array(z.string()).min(1, "Choose at least one account.").max(20),
  caption: z.string().max(63206),
  title: z.string().max(200).nullish(),
  scheduledAt: z.iso.datetime({ offset: true }),
});

export const POST = route(async (req, user) => {
  const input = await parseBody(req, body);
  const rows = await schedulePosts(user.id, { ...input, scheduledAt: new Date(input.scheduledAt) });
  return NextResponse.json({ posts: rows.map((r) => r.id) });
});
