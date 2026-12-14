import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { clips, exportsTable, profiles, transcripts, type Sentence } from "@/db/schema";
import { ownedProject } from "./api";
import { creditBalance } from "./credits";
import { storage } from "./storage";

/** Everything the project page shows, in one JSON-safe object. Polled while work is running. */
export async function loadProjectView(userId: string, projectId: string) {
  const project = await ownedProject(userId, projectId);
  const [transcript, clipRows, balance, profile] = await Promise.all([
    db.query.transcripts.findFirst({
      where: eq(transcripts.projectId, project.id),
      columns: { provider: true, sentences: true },
    }),
    db.select().from(clips).where(and(eq(clips.projectId, project.id), eq(clips.deleted, false))).orderBy(asc(clips.rank)),
    creditBalance(userId),
    db.query.profiles.findFirst({ where: eq(profiles.userId, userId) }),
  ]);

  const exportRows = clipRows.length
    ? await db
        .select()
        .from(exportsTable)
        .where(inArray(exportsTable.clipId, clipRows.map((c) => c.id)))
        .orderBy(desc(exportsTable.createdAt))
    : [];

  const sentences: Sentence[] = transcript?.sentences ?? [];
  const textOf = (from: number, to: number) =>
    sentences
      .slice(from, to + 1)
      .map((s) => s.text)
      .join(" ");

  const store = storage();
  const clipViews = await Promise.all(
    clipRows.map(async (c) => ({
      id: c.id,
      rank: c.rank,
      title: c.title,
      hook: c.hook,
      payoff: c.payoff,
      reason: c.reason,
      contextWarning: c.contextWarning,
      focus: c.focus,
      picker: c.picker,
      startSec: c.startSec,
      endSec: c.endSec,
      startSentence: c.startSentence,
      endSentence: c.endSentence,
      text: textOf(c.startSentence, c.endSentence),
      before: c.startSentence > 0 ? sentences[c.startSentence - 1]?.text ?? null : null,
      after: c.endSentence + 1 < sentences.length ? sentences[c.endSentence + 1]?.text ?? null : null,
      previewStatus: c.previewStatus,
      previewUrl: c.previewKey && c.previewStatus === "ready" ? await store.readUrl(c.previewKey) : null,
      exports: exportRows
        .filter((e) => e.clipId === c.id)
        .map((e) => ({
          id: e.id,
          status: e.status,
          aspect: e.aspect,
          captionStyle: e.captionStyle,
          error: e.error,
          createdAt: e.createdAt.toISOString(),
        })),
    })),
  );

  return {
    project: {
      id: project.id,
      title: project.title,
      status: project.status,
      statusDetail: project.statusDetail,
      error: project.error,
      language: project.language,
      contentType: project.contentType,
      durationSec: project.durationSec,
      createdAt: project.createdAt.toISOString(),
    },
    demoTranscript: transcript?.provider === "fake",
    clips: clipViews,
    balanceSeconds: balance,
    plan: profile?.plan ?? "free",
  };
}

export type ProjectView = Awaited<ReturnType<typeof loadProjectView>>;
export type ClipView = ProjectView["clips"][number];
