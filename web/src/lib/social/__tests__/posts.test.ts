import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool } from "@/db";
import { clips, exportsTable, jobs, posts, projects, socialAccounts, users } from "@/db/schema";
import { captionProblems } from "../platforms";
import { phoneToken, readPhoneToken } from "../phone";
import { cancelPost, schedulePosts, updatePost } from "../posts";

const dbUp = await pool.query("select 1 from posts limit 1").then(
  () => true,
  () => false,
);
afterAll(() => pool.end());

async function world() {
  const userId = `u_${randomUUID().slice(0, 8)}`;
  await db.insert(users).values({ id: userId, name: "T", email: `${userId}@example.com` });
  const [p] = await db.insert(projects).values({ userId, title: "Sunday", sourceKey: "k", sourceFilename: "s.mp4", sourceSize: 1 }).returning();
  const [c] = await db
    .insert(clips)
    .values({ projectId: p.id, rank: 1, title: "Grace that holds", hook: "h", payoff: "p", reason: "r", picker: "heuristic", startSentence: 0, endSentence: 2, startSec: 0, endSec: 30 })
    .returning();
  const [e] = await db.insert(exportsTable).values({ clipId: c.id, userId, status: "done", outputKey: "k.mp4", creditsCharged: 30 }).returning();
  const account = async (platform: "test" | "x" | "youtube", status: "ok" | "needs_reconnect" = "ok") =>
    (
      await db
        .insert(socialAccounts)
        .values({ userId, platform, externalId: randomUUID(), name: `${platform} acct`, accessToken: "v1:x", status })
        .returning()
    )[0];
  return { userId, exportId: e.id, account };
}

const soon = () => new Date(Date.now() + 3600_000);
const jobsFor = async (postId: string) =>
  (await db.select().from(jobs).where(eq(jobs.type, "publish_post"))).filter((j) => (j.payload as { postId: string }).postId === postId);

describe.skipIf(!dbUp)("scheduling", () => {
  it("schedules one post per account and queues each at its time", async () => {
    const w = await world();
    const [a, b] = [await w.account("test"), await w.account("youtube")];
    const at = soon();
    const rows = await schedulePosts(w.userId, { exportId: w.exportId, accountIds: [a.id, b.id], caption: "Grace #sermon", scheduledAt: at });
    expect(rows).toHaveLength(2);
    // YouTube gets a title (the clip's, by default); others don't need one.
    expect(rows.find((r) => r.accountId === b.id)!.title).toBe("Grace that holds");
    expect(rows.find((r) => r.accountId === a.id)!.title).toBeNull();
    const [job] = await jobsFor(rows[0].id);
    expect(job.runAfter.getTime()).toBe(at.getTime());
    expect(job.maxAttempts).toBe(6);
    expect(job.payload).toEqual({ postId: rows[0].id, version: 0 });
  });

  it("refuses times in the past, broken accounts, long captions and duplicates", async () => {
    const w = await world();
    const ok = await w.account("test");
    const x = await w.account("x");
    const broken = await w.account("test", "needs_reconnect");
    const base = { exportId: w.exportId, caption: "hi", scheduledAt: soon() };
    await expect(schedulePosts(w.userId, { ...base, accountIds: [ok.id], scheduledAt: new Date(Date.now() - 3600_000) })).rejects.toThrow(/already passed/);
    await expect(schedulePosts(w.userId, { ...base, accountIds: [broken.id] })).rejects.toThrow(/Reconnect/);
    await expect(schedulePosts(w.userId, { ...base, accountIds: [x.id], caption: "x".repeat(281) })).rejects.toThrow(/X allows 280/);
    await schedulePosts(w.userId, { ...base, accountIds: [ok.id] });
    await expect(schedulePosts(w.userId, { ...base, accountIds: [ok.id] })).rejects.toThrow(/already scheduled/);
  });

  it("a slightly late 'now' still posts now", async () => {
    const w = await world();
    const a = await w.account("test");
    const [row] = await schedulePosts(w.userId, { exportId: w.exportId, accountIds: [a.id], caption: "hi", scheduledAt: new Date(Date.now() - 60_000) });
    expect(row.scheduledAt.getTime()).toBeGreaterThan(Date.now() - 5000);
  });

  it("other people can't schedule your exports or touch your posts", async () => {
    const w = await world();
    const other = await world();
    const a = await w.account("test");
    const theirs = await other.account("test");
    await expect(schedulePosts(other.userId, { exportId: w.exportId, accountIds: [theirs.id], caption: "x", scheduledAt: soon() })).rejects.toThrow(/Export not found/);
    await expect(schedulePosts(w.userId, { exportId: w.exportId, accountIds: [theirs.id], caption: "x", scheduledAt: soon() })).rejects.toThrow(/Account not found/);
    const [p] = await schedulePosts(w.userId, { exportId: w.exportId, accountIds: [a.id], caption: "x", scheduledAt: soon() });
    await expect(cancelPost(other.userId, p.id)).rejects.toThrow(/not found/);
  });

  it("rescheduling bumps the version and queues a new job; retry puts a failed post back", async () => {
    const w = await world();
    const a = await w.account("test");
    const [p] = await schedulePosts(w.userId, { exportId: w.exportId, accountIds: [a.id], caption: "x", scheduledAt: soon() });
    const later = new Date(Date.now() + 7200_000);
    const moved = await updatePost(w.userId, p.id, { scheduledAt: later, caption: "new words" });
    expect(moved.version).toBe(1);
    expect(moved.caption).toBe("new words");
    expect((await jobsFor(p.id)).map((j) => (j.payload as { version: number }).version).sort()).toEqual([0, 1]);

    await db.update(posts).set({ status: "failed", error: "boom", errorKind: "temporary" }).where(eq(posts.id, p.id));
    const retried = await updatePost(w.userId, p.id, {});
    expect(retried.status).toBe("scheduled");
    expect(retried.error).toBeNull();
    expect(retried.scheduledAt.getTime()).toBeLessThanOrEqual(Date.now());
    expect(retried.version).toBe(2);
  });

  it("can't edit a post that's live or uploading; cancel stops the queued job", async () => {
    const w = await world();
    const a = await w.account("test");
    const [p] = await schedulePosts(w.userId, { exportId: w.exportId, accountIds: [a.id], caption: "x", scheduledAt: soon() });
    await db.update(posts).set({ status: "publishing" }).where(eq(posts.id, p.id));
    await expect(updatePost(w.userId, p.id, { caption: "y" })).rejects.toThrow(/uploading/);
    await expect(cancelPost(w.userId, p.id)).rejects.toThrow(/uploading/);
    await db.update(posts).set({ status: "scheduled" }).where(eq(posts.id, p.id));
    const c = await cancelPost(w.userId, p.id);
    expect(c.status).toBe("canceled");
    expect(c.version).toBe(1); // the queued version-0 job will find a newer version and do nothing
    const [still] = await db.select().from(posts).where(and(eq(posts.id, p.id)));
    expect(still.status).toBe("canceled");
  });
});

describe("captions and phone links", () => {
  it("checks caption limits per platform", () => {
    expect(captionProblems("hi", ["x", "tiktok"])).toEqual([]);
    expect(captionProblems("y".repeat(300), ["x", "tiktok"])).toEqual(["X allows 280 characters; this caption has 300."]);
    expect(captionProblems(Array.from({ length: 31 }, (_, i) => `#t${i}`).join(" "), ["instagram"])[0]).toMatch(/30 hashtags/);
  });

  it("phone links are signed and expire", () => {
    const t = phoneToken("e1", "p1");
    expect(readPhoneToken(t)).toEqual({ exportId: "e1", postId: "p1" });
    expect(readPhoneToken(t.slice(0, -2) + (t.endsWith("AA") ? "BB" : "AA"))).toBeNull();
    const [body, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ e: "someone-else", x: 9e9 })).toString("base64url");
    expect(readPhoneToken(`${forged}.${sig}`)).toBeNull();
    expect(readPhoneToken(`${body}.${sig}`, Date.now() + 8 * 864e5)).toBeNull();
  });
});
