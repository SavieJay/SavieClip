import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { brandKits, chapters, clips, exportsTable, posts, profiles, socialAccounts, transcripts, type Sentence } from "@/db/schema";
import { ownedProject } from "./api";
import { approvalState } from "./approval";
import { activePlan } from "./billing/core";
import { creditBalance } from "./credits";
import { storage } from "./storage";

/** Everything the project page shows, in one JSON-safe object. Polled while work is running. */
export async function loadProjectView(userId: string, projectId: string) {
  const project = await ownedProject(userId, projectId);
  const [transcript, clipRows, balance, active, brand, accounts, chapterRows, profile] = await Promise.all([
    db.query.transcripts.findFirst({
      where: eq(transcripts.projectId, project.id),
      columns: { provider: true, sentences: true },
    }),
    db.select().from(clips).where(and(eq(clips.projectId, project.id), eq(clips.deleted, false))).orderBy(asc(clips.rank)),
    creditBalance(userId),
    activePlan(userId),
    db.query.brandKits.findFirst({ where: eq(brandKits.userId, userId), columns: { captionStyle: true } }),
    db
      .select({ id: socialAccounts.id, platform: socialAccounts.platform, name: socialAccounts.name, status: socialAccounts.status })
      .from(socialAccounts)
      .where(eq(socialAccounts.userId, userId))
      .orderBy(asc(socialAccounts.platform), asc(socialAccounts.name)),
    db.select().from(chapters).where(eq(chapters.projectId, project.id)).orderBy(asc(chapters.idx)),
    db.query.profiles.findFirst({
      where: eq(profiles.userId, userId),
      columns: { scriptureCards: true, scriptureTranslation: true, requireApproval: true, approverName: true },
    }),
  ]);

  const exportRows = clipRows.length
    ? await db
        .select()
        .from(exportsTable)
        .where(inArray(exportsTable.clipId, clipRows.map((c) => c.id)))
        .orderBy(desc(exportsTable.createdAt))
    : [];

  const postRows = exportRows.length
    ? await db
        .select({ exportId: posts.exportId, accountId: posts.accountId, status: posts.status, scheduledAt: posts.scheduledAt })
        .from(posts)
        .where(inArray(posts.exportId, exportRows.map((e) => e.id)))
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
      sentences: sentences.slice(c.startSentence, c.endSentence + 1).map((s) => ({ i: s.i, text: s.text })),
      chapterIdx: c.chapterIdx,
      scripture: c.scripture ?? [],
      scriptureSettings: c.scriptureSettings,
      approval: {
        state: approvalState(c),
        by: c.approvalBy,
        note: c.approvalNote,
        decidedAt: c.approvalDecidedAt?.toISOString() ?? null,
      },
      framingMode: c.framingMode,
      framingPersonCx: c.framingPersonCx,
      people: await Promise.all(
        (c.framing?.people ?? []).map(async (p) => ({
          id: p.id,
          cx: p.cx,
          presence: p.presence,
          thumbUrl: p.thumbKey ? await store.readUrl(p.thumbKey) : null,
        })),
      ),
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
          framing: e.framing,
          error: e.error,
          createdAt: e.createdAt.toISOString(),
          posts: postRows
            .filter((p) => p.exportId === e.id && p.status !== "canceled")
            .map((p) => ({ accountId: p.accountId, status: p.status, scheduledAt: p.scheduledAt.toISOString() })),
        })),
    })),
  );

  return {
    project: {
      id: project.id,
      title: project.title,
      status: project.status,
      statusDetail: project.statusDetail,
      imported: Boolean(project.sourceUrl),
      error: project.error,
      language: project.language,
      contentType: project.contentType,
      durationSec: project.durationSec,
      createdAt: project.createdAt.toISOString(),
    },
    demoTranscript: transcript?.provider === "fake",
    clips: clipViews,
    chapters: chapterRows.map((ch) => ({
      idx: ch.idx,
      title: ch.title,
      kind: ch.kind,
      summary: ch.summary,
      startSec: ch.startSec,
      endSec: ch.endSec,
    })),
    settings: {
      scriptureCards: profile?.scriptureCards ?? true,
      scriptureTranslation: profile?.scriptureTranslation ?? "KJV",
      requireApproval: profile?.requireApproval ?? false,
      approverName: profile?.approverName ?? "",
    },
    accounts,
    balanceSeconds: balance,
    plan: active.plan,
    /** The export panel starts on the brand kit's caption style. */
    captionStyle: brand?.captionStyle ?? "bold",
  };
}

export type ProjectView = Awaited<ReturnType<typeof loadProjectView>>;
export type ClipView = ProjectView["clips"][number];
export type ChapterView = ProjectView["chapters"][number];
