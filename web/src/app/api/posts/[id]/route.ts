import { NextResponse } from "next/server";
import { z } from "zod";
import { parseBody, route } from "@/lib/api";
import { cancelPost, updatePost } from "@/lib/social/posts";

type Ctx = { params: Promise<{ id: string }> };

const body = z.object({
  scheduledAt: z.iso.datetime({ offset: true }).optional(),
  caption: z.string().max(63206).optional(),
  title: z.string().max(200).nullish(),
});

/** Move, edit, or (for a failed post) retry. */
export const PATCH = route<Ctx>(async (req, user, { params }) => {
  const { id } = await params;
  const input = await parseBody(req, body);
  const row = await updatePost(user.id, id, { ...input, scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : undefined });
  return NextResponse.json({ status: row.status });
});

export const DELETE = route<Ctx>(async (_req, user, { params }) => {
  const { id } = await params;
  await cancelPost(user.id, id);
  return NextResponse.json({ ok: true });
});
