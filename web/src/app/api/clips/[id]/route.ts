import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { clips, transcripts } from "@/db/schema";
import { HttpError, ownedClip, parseBody, route } from "@/lib/api";
import { enqueue } from "@/lib/jobs";

type Ctx = { params: Promise<{ id: string }> };

const MAX_SECONDS = 180;

const body = z.union([
  z.object({ deleted: z.literal(true) }),
  z.object({
    /** Move the start by whole sentences: -1 adds the sentence before, +1 drops the first sentence. */
    start: z.number().int().min(-1).max(1).default(0),
    /** Move the end by whole sentences: +1 adds the next sentence, -1 drops the last one. */
    end: z.number().int().min(-1).max(1).default(0),
  }),
]);

export const PATCH = route<Ctx>(async (req, user, { params }) => {
  const { clip } = await ownedClip(user.id, (await params).id);
  const input = await parseBody(req, body);

  if ("deleted" in input) {
    await db.update(clips).set({ deleted: true }).where(eq(clips.id, clip.id));
    return NextResponse.json({ ok: true });
  }

  const transcript = await db.query.transcripts.findFirst({
    where: eq(transcripts.projectId, clip.projectId),
    columns: { sentences: true },
  });
  const sentences = transcript?.sentences ?? [];
  const startSentence = clip.startSentence + input.start;
  const endSentence = clip.endSentence + input.end;
  if (startSentence < 0 || endSentence >= sentences.length || startSentence > endSentence) {
    throw new HttpError(400, "The clip can't be made any shorter or longer in that direction.");
  }
  const startSec = sentences[startSentence].s;
  const endSec = sentences[endSentence].e;
  if (endSec - startSec > MAX_SECONDS) throw new HttpError(400, "Clips can be at most 3 minutes long.");

  await db
    .update(clips)
    .set({ startSentence, endSentence, startSec, endSec, previewStatus: "pending" })
    .where(eq(clips.id, clip.id));
  await enqueue("render_preview", { clipId: clip.id });
  return NextResponse.json({ ok: true });
});
