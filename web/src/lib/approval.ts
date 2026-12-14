import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { clips, notifications, profiles, projects } from "@/db/schema";
import { HttpError } from "./api";
import { env } from "./env";

/*
 * Approval before posting: the owner sends a link to a pastor, producer or client, who watches the
 * clip and approves it or asks for changes, without an account. The link is signed for one clip at
 * one preview revision, so any edit after it was sent needs a fresh look.
 */

export const APPROVAL_LINK_DAYS = 14;

type Payload = { c: string; r: number; x: number };

const sign = (body: string) =>
  createHmac("sha256", `approve:${env.BETTER_AUTH_SECRET}`).update(body).digest().subarray(0, 18).toString("base64url");

export function approvalToken(clipId: string, rev: number, now = Date.now()): string {
  const payload: Payload = { c: clipId, r: rev, x: Math.floor(now / 1000) + APPROVAL_LINK_DAYS * 86400 };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function readApprovalToken(token: string, now = Date.now()): { clipId: string; rev: number } | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(sig);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as Payload;
    if (typeof p.c !== "string" || typeof p.r !== "number" || p.x * 1000 < now) return null;
    return { clipId: p.c, rev: p.r };
  } catch {
    return null;
  }
}

export const approvalUrl = (token: string) => `${env.BETTER_AUTH_URL}/a/${token}`;

export type ApprovalState = "none" | "pending" | "approved" | "changes_requested" | "changed";

type ClipApproval = { approvalStatus: string; approvalRev: number | null; previewRev: number };

/** Where a clip stands. An approval (or a pending request) only counts for the version that was reviewed. */
export function approvalState(clip: ClipApproval): ApprovalState {
  if (clip.approvalStatus === "none") return "none";
  if ((clip.approvalStatus === "approved" || clip.approvalStatus === "pending") && clip.approvalRev !== clip.previewRev) {
    return "changed";
  }
  return clip.approvalStatus as ApprovalState;
}

export async function requiresApproval(userId: string) {
  const profile = await db.query.profiles.findFirst({ where: eq(profiles.userId, userId), columns: { requireApproval: true } });
  return profile?.requireApproval ?? false;
}

/** Throws when the user's clips need approval and this one isn't approved as it looks now. */
export async function assertApproved(userId: string, clip: ClipApproval) {
  if (!(await requiresApproval(userId))) return;
  const state = approvalState(clip);
  if (state === "approved") return;
  throw new HttpError(
    403,
    state === "changed"
      ? "This clip changed after it was approved. Ask for approval again before posting."
      : "This clip needs approval before it can be posted. Send it for approval from the project page.",
  );
}

/** The owner asks for a review: marks the clip pending at its current revision and returns the link. */
export async function requestApproval(clipId: string) {
  const [row] = await db
    .update(clips)
    .set({
      approvalStatus: "pending",
      approvalRev: sql`${clips.previewRev}`,
      approvalNote: null,
      approvalBy: null,
      approvalDecidedAt: null,
    })
    .where(eq(clips.id, clipId))
    .returning({ previewRev: clips.previewRev });
  return approvalUrl(approvalToken(clipId, row.previewRev));
}

/** The reviewer's decision, from the shared link. Only counts if the clip still looks as it did when sent. */
export async function decide(token: string, input: { approve: boolean; name: string; note: string }) {
  const link = readApprovalToken(token);
  if (!link) throw new HttpError(410, "This link has expired. Ask for a new one.");
  const [row] = await db
    .select({ clip: clips, userId: projects.userId, projectId: projects.id })
    .from(clips)
    .innerJoin(projects, eq(clips.projectId, projects.id))
    .where(and(eq(clips.id, link.clipId), eq(clips.deleted, false)));
  if (!row) throw new HttpError(404, "This clip was removed.");
  if (row.clip.previewRev !== link.rev) {
    throw new HttpError(409, "This clip was edited after the link was sent. Ask for a new link to see the latest version.");
  }
  const name = input.name.trim().slice(0, 80);
  const note = input.note.trim().slice(0, 1000);
  if (!input.approve && !note) throw new HttpError(400, "Say what should change, so it can be fixed.");
  const status = input.approve ? "approved" : "changes_requested";
  await db.transaction(async (tx) => {
    await tx
      .update(clips)
      .set({ approvalStatus: status, approvalRev: link.rev, approvalBy: name || null, approvalNote: note || null, approvalDecidedAt: new Date() })
      .where(and(eq(clips.id, row.clip.id), eq(clips.previewRev, link.rev)));
    const who = name || "Your reviewer";
    await tx
      .insert(notifications)
      .values({
        userId: row.userId,
        kind: input.approve ? "clip_approved" : "clip_changes_requested",
        title: input.approve ? `${who} approved “${row.clip.title}”` : `${who} asked for changes to “${row.clip.title}”`,
        body: note || (input.approve ? "It's ready to post." : ""),
        link: `/projects/${row.projectId}#clip-${row.clip.id}`,
        dedupeKey: `approval:${row.clip.id}:${link.rev}:${status}`,
      })
      .onConflictDoNothing();
  });
  return status;
}
