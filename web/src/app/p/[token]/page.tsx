import { and, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { clips, exportsTable, posts } from "@/db/schema";
import { Logo } from "@/components/logo";
import { PhoneShare } from "@/components/phone-share";
import { readPhoneToken } from "@/lib/social/phone";
import { storage } from "@/lib/storage";

export const metadata: Metadata = { title: "Your clip", robots: { index: false, follow: false } };

/** Opened on a phone from the QR code: no sign-in, just the video and its caption. */
export default async function PhonePage({ params }: PageProps<"/p/[token]">) {
  const { token } = await params;
  const link = readPhoneToken(token);
  if (!link) {
    return (
      <main className="mx-auto max-w-md px-5 py-16 text-center">
        <Logo />
        <h1 className="mt-8 font-display text-2xl font-extrabold">This link has expired</h1>
        <p className="mt-2 text-ink-soft">Links last 7 days. Make a new one from SavieClip with “Send to my phone”.</p>
      </main>
    );
  }
  const [row] = await db
    .select({ exp: exportsTable, title: clips.title })
    .from(exportsTable)
    .innerJoin(clips, eq(exportsTable.clipId, clips.id))
    .where(eq(exportsTable.id, link.exportId));
  if (!row || row.exp.status !== "done" || !row.exp.outputKey) notFound();
  const post = link.postId
    ? await db.query.posts.findFirst({ where: and(eq(posts.id, link.postId), eq(posts.exportId, row.exp.id)) })
    : undefined;

  const store = storage();
  const slug = row.title.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "clip";
  const fileName = `${slug}.mp4`;
  const [videoUrl, downloadUrl] = await Promise.all([
    store.readUrl(row.exp.outputKey),
    store.readUrl(row.exp.outputKey, { downloadName: fileName }),
  ]);

  return (
    <main className="mx-auto w-full max-w-md px-4 py-6">
      <Logo />
      <h1 className="mt-5 font-display text-2xl font-extrabold leading-tight">{row.title}</h1>
      <video src={videoUrl} controls playsInline preload="metadata" className="mt-4 max-h-[60dvh] w-full rounded-3xl bg-stage shadow-card" />
      <PhoneShare videoUrl={videoUrl} downloadUrl={downloadUrl} fileName={fileName} caption={post?.caption ?? row.title} />
    </main>
  );
}
