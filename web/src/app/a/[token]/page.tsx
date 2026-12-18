import { and, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { db } from "@/db";
import { clips, profiles, projects, transcripts } from "@/db/schema";
import { ApprovalForm } from "@/components/approval-form";
import { Logo } from "@/components/logo";
import { readApprovalToken } from "@/lib/approval";
import { storage } from "@/lib/storage";

export const metadata: Metadata = { title: "Review a clip", robots: { index: false, follow: false } };

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <main className="mx-auto max-w-md px-5 py-16 text-center">
      <Logo />
      <h1 className="mt-8 font-display text-2xl font-extrabold">{title}</h1>
      <p className="mt-2 text-ink-soft">{body}</p>
    </main>
  );
}

/** Opened from a shared approval link: no sign-in, just the clip and two buttons. */
export default async function ApprovalPage({ params }: PageProps<"/a/[token]">) {
  const { token } = await params;
  const link = readApprovalToken(token);
  if (!link) return <Notice title="This link has expired" body="Approval links last 14 days. Ask for a new one." />;

  const [row] = await db
    .select({ clip: clips, project: projects })
    .from(clips)
    .innerJoin(projects, eq(clips.projectId, projects.id))
    .where(and(eq(clips.id, link.clipId), eq(clips.deleted, false)));
  if (!row) return <Notice title="This clip was removed" body="There's nothing left to review here." />;
  const { clip, project } = row;
  if (clip.previewRev !== link.rev) {
    return <Notice title="This clip has changed" body="It was edited after this link was sent. Ask for a new link to see the latest version." />;
  }

  const [transcript, owner] = await Promise.all([
    db.query.transcripts.findFirst({ where: eq(transcripts.projectId, project.id), columns: { sentences: true } }),
    db.query.profiles.findFirst({ where: eq(profiles.userId, project.userId), columns: { approverName: true } }),
  ]);
  const text = (transcript?.sentences ?? [])
    .slice(clip.startSentence, clip.endSentence + 1)
    .map((s) => s.text)
    .join(" ");
  const videoUrl = clip.previewKey && clip.previewStatus === "ready" ? await storage().readUrl(clip.previewKey) : null;
  const cards = (clip.scripture ?? []).filter((c) => c.show && clip.scriptureSettings.on !== false);
  const decided = clip.approvalRev === link.rev && (clip.approvalStatus === "approved" || clip.approvalStatus === "changes_requested");

  return (
    <main className="relative mx-auto w-full max-w-md px-4 py-6">
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden opacity-30">
        <div className="aurora-a absolute -left-20 top-10 size-72 rounded-full bg-flame/50 blur-[90px]" />
        <div className="aurora-b absolute -right-16 top-1/3 size-72 rounded-full bg-glow/50 blur-[90px]" />
      </div>
      <Logo />
      <p className="mt-6 text-sm font-medium text-ink-soft">From “{project.title}”</p>
      <h1 className="mt-1 font-display text-2xl font-extrabold leading-tight">{clip.title}</h1>
      {videoUrl ? (
        <video src={videoUrl} controls playsInline preload="metadata" className="blur-rise mt-4 max-h-[60dvh] w-full rounded-3xl bg-stage shadow-[0_20px_50px_rgb(242_84_45/0.25)] [animation-delay:120ms]" />
      ) : (
        <p className="mt-4 rounded-3xl bg-paper p-6 text-center text-sm text-ink-soft">The preview is still being made. Refresh in a minute.</p>
      )}
      <p className="mt-2 text-sm text-ink-soft">
        This is a light preview. The posted version is sharper, with the same captions and framing.
      </p>

      {clip.contextWarning && (
        <p className="mt-4 rounded-2xl bg-warn/10 px-4 py-3 text-sm text-warn ring-1 ring-warn/20">
          <strong>Check the context.</strong> {clip.contextWarning}
        </p>
      )}

      {cards.length > 0 && (
        <section className="mt-4 space-y-2">
          <h2 className="text-sm font-semibold">Scripture shown on screen</h2>
          {cards.map((c) => (
            <blockquote key={c.ref} className="rounded-2xl bg-paper px-4 py-3 text-sm">
              <span className="font-semibold">{c.ref}</span> · {c.text}
            </blockquote>
          ))}
        </section>
      )}

      <details className="mt-4 rounded-2xl bg-paper px-4 py-3 text-sm">
        <summary className="min-h-8 cursor-pointer font-semibold">Read what&apos;s said</summary>
        <p className="mt-2 leading-relaxed">{text}</p>
      </details>

      <ApprovalForm
        token={token}
        reviewerName={owner?.approverName ?? ""}
        decided={decided ? { approved: clip.approvalStatus === "approved", by: clip.approvalBy, note: clip.approvalNote } : null}
      />
    </main>
  );
}
