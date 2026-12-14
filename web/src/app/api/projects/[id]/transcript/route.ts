import { and, eq, gte, lte } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { clips, profiles, transcripts } from "@/db/schema";
import { HttpError, ownedProject, parseBody, route } from "@/lib/api";
import { refreshPreviews } from "@/lib/previews";
import { EditError, MAX_SENTENCE_CHARS, editSentence, mergeVocabulary, newTerms } from "@/lib/transcript-edit";

type Ctx = { params: Promise<{ id: string }> };

const body = z.object({
  edits: z
    .array(z.object({ sentence: z.number().int().min(0), text: z.string().max(MAX_SENTENCE_CHARS) }))
    .min(1)
    .max(50),
  /** Also add new or respelled names and words to the user's word list for future uploads. */
  remember: z.boolean().default(false),
});

/**
 * Corrects the transcript. Fixed once, it's fixed everywhere: every clip that shows these
 * sentences gets a new preview, and every export from now on uses the corrected words.
 */
export const PATCH = route<Ctx>(async (req, user, { params }) => {
  const project = await ownedProject(user.id, (await params).id);
  const input = await parseBody(req, body);

  const result = await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ words: transcripts.words, sentences: transcripts.sentences })
      .from(transcripts)
      .where(eq(transcripts.projectId, project.id))
      .for("update");
    if (!row) throw new HttpError(409, "This video hasn't been transcribed yet.");

    let { words, sentences } = row;
    const touched: number[] = [];
    const terms: string[] = [];
    for (const edit of input.edits) {
      const before = sentences[edit.sentence]?.text ?? "";
      try {
        const r = editSentence(words, sentences, edit.sentence, edit.text);
        if (!r.changed) continue;
        ({ words, sentences } = r);
      } catch (err) {
        if (err instanceof EditError) throw new HttpError(400, err.message);
        throw err;
      }
      touched.push(edit.sentence);
      terms.push(...newTerms(before, sentences[edit.sentence].text));
    }
    if (touched.length === 0) return { touched, remembered: [] as string[] };

    await tx.update(transcripts).set({ words, sentences, editedAt: new Date() }).where(eq(transcripts.projectId, project.id));

    let remembered: string[] = [];
    if (input.remember && terms.length) {
      const profile = await tx.query.profiles.findFirst({ where: eq(profiles.userId, user.id), columns: { vocabulary: true } });
      const before = profile?.vocabulary ?? "";
      const merged = mergeVocabulary(before, terms);
      remembered = merged.split("\n").filter((l) => l && !before.split("\n").includes(l));
      await tx
        .insert(profiles)
        .values({ userId: user.id, vocabulary: merged })
        .onConflictDoUpdate({ target: profiles.userId, set: { vocabulary: merged } });
    }
    return { touched, remembered };
  });

  if (result.touched.length) {
    const lo = Math.min(...result.touched);
    const hi = Math.max(...result.touched);
    const candidates = await db
      .select({ id: clips.id, start: clips.startSentence, end: clips.endSentence })
      .from(clips)
      .where(and(eq(clips.projectId, project.id), eq(clips.deleted, false), lte(clips.startSentence, hi), gte(clips.endSentence, lo)));
    const affected = candidates.filter((c) => result.touched.some((i) => c.start <= i && i <= c.end));
    await refreshPreviews(affected.map((c) => c.id));
    return NextResponse.json({ ok: true, updatedClips: affected.length, remembered: result.remembered });
  }
  return NextResponse.json({ ok: true, updatedClips: 0, remembered: [] });
});
