import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool } from "@/db";
import { clips, exportsTable, notifications, profiles, projects, socialAccounts, users } from "@/db/schema";
import { approvalState, approvalToken, decide, readApprovalToken, requestApproval } from "../approval";
import { schedulePosts } from "../social/posts";

const dbUp = await pool.query("select approval_status from clips limit 1").then(
  () => true,
  () => false,
);
afterAll(() => pool.end());

describe("approval links", () => {
  it("are signed for one clip and revision, and expire", () => {
    const now = Date.now();
    const t = approvalToken("c1", 3, now);
    expect(readApprovalToken(t, now)).toEqual({ clipId: "c1", rev: 3 });
    expect(readApprovalToken(t, now + 15 * 86400_000)).toBeNull();
    const [body, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ c: "c2", r: 3, x: 9e9 })).toString("base64url");
    expect(readApprovalToken(`${forged}.${sig}`, now)).toBeNull();
    expect(readApprovalToken(`${body}.x${sig.slice(1)}`, now)).toBeNull();
  });

  it("only count for the version that was reviewed", () => {
    expect(approvalState({ approvalStatus: "none", approvalRev: null, previewRev: 2 })).toBe("none");
    expect(approvalState({ approvalStatus: "approved", approvalRev: 2, previewRev: 2 })).toBe("approved");
    expect(approvalState({ approvalStatus: "approved", approvalRev: 2, previewRev: 3 })).toBe("changed");
    expect(approvalState({ approvalStatus: "pending", approvalRev: 1, previewRev: 3 })).toBe("changed");
    expect(approvalState({ approvalStatus: "changes_requested", approvalRev: 1, previewRev: 3 })).toBe("changes_requested");
  });
});

describe.skipIf(!dbUp)("approval before posting", () => {
  async function world() {
    const userId = `u_${randomUUID().slice(0, 8)}`;
    await db.insert(users).values({ id: userId, name: "T", email: `${userId}@example.com` });
    await db.insert(profiles).values({ userId, requireApproval: true, approverName: "Pastor Femi" });
    const [p] = await db.insert(projects).values({ userId, title: "Sunday", sourceKey: "k", sourceFilename: "s.mp4", sourceSize: 1 }).returning();
    const [c] = await db
      .insert(clips)
      .values({ projectId: p.id, rank: 1, title: "Grace", hook: "h", payoff: "p", reason: "r", picker: "heuristic", startSentence: 0, endSentence: 1, startSec: 0, endSec: 20, previewRev: 4, previewStatus: "ready" })
      .returning();
    const [e] = await db.insert(exportsTable).values({ clipId: c.id, userId, status: "done", outputKey: "k.mp4", creditsCharged: 20 }).returning();
    const [a] = await db.insert(socialAccounts).values({ userId, platform: "test", externalId: randomUUID(), name: "Test", accessToken: "v1:x" }).returning();
    const post = () => schedulePosts(userId, { exportId: e.id, accountIds: [a.id], caption: "Grace", scheduledAt: new Date(Date.now() + 3600_000) });
    return { userId, clipId: c.id, post };
  }
  const tokenOf = (url: string) => url.split("/a/")[1];

  it("locks posting until the reviewer approves the current version", async () => {
    const w = await world();
    await expect(w.post()).rejects.toThrow(/needs approval/);

    const url = await requestApproval(w.clipId);
    await expect(w.post()).rejects.toThrow(/needs approval/);
    await expect(decide(tokenOf(url), { approve: false, name: "Femi", note: "" })).rejects.toThrow(/what should change/);
    await decide(tokenOf(url), { approve: true, name: "Femi", note: "" });

    const [clip] = await db.select().from(clips).where(eq(clips.id, w.clipId));
    expect([clip.approvalStatus, clip.approvalBy, clip.approvalRev]).toEqual(["approved", "Femi", 4]);
    expect(await w.post()).toHaveLength(1);
    const [n] = await db.select().from(notifications).where(eq(notifications.userId, w.userId));
    expect(n.kind).toBe("clip_approved");
    expect(n.title).toContain("Femi approved");
  });

  it("needs a fresh look after any edit, and refuses stale links", async () => {
    const w = await world();
    const url = await requestApproval(w.clipId);
    await decide(tokenOf(url), { approve: true, name: "", note: "" });
    await db.update(clips).set({ previewRev: 5 }).where(eq(clips.id, w.clipId)); // e.g. a trim
    await expect(w.post()).rejects.toThrow(/changed after it was approved/);
    await expect(decide(tokenOf(url), { approve: true, name: "", note: "" })).rejects.toThrow(/edited after the link was sent/);

    const again = await requestApproval(w.clipId);
    await decide(tokenOf(again), { approve: false, name: "", note: "Start one sentence earlier" });
    const [clip] = await db.select().from(clips).where(eq(clips.id, w.clipId));
    expect([clip.approvalStatus, clip.approvalNote]).toEqual(["changes_requested", "Start one sentence earlier"]);
    await expect(w.post()).rejects.toThrow(/needs approval/);
  });
});
