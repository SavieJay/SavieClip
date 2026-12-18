import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, jobs, type JobType } from "@/db/schema";
import { env } from "@/lib/env";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

type Options = { tx?: Tx; runAfter?: Date; maxAttempts?: number };

/** Queues work for the video worker and wakes it with NOTIFY. Pass `tx` to enqueue inside a transaction, `runAfter` to delay it. */
export async function enqueue(type: JobType, payload: Record<string, unknown>, opts: Options = {}) {
  const runner = opts.tx ?? db;
  const [job] = await runner
    .insert(jobs)
    .values({
      type,
      payload,
      ...(opts.runAfter ? { runAfter: opts.runAfter } : {}),
      ...(opts.maxAttempts ? { maxAttempts: opts.maxAttempts } : {}),
    })
    .returning({ id: jobs.id });
  await runner.execute(sql`select pg_notify('jobs', ${type})`);
  await wakeWorker();
  return job.id;
}

/**
 * In production the worker sleeps between jobs so the database can pause (Neon's free plan
 * bills only while it's awake), so it can't hear NOTIFY. This pings its wake address instead.
 * The worker keeps looking for a few seconds after a ping, so a job still inside a transaction
 * when the ping lands is picked up once it commits.
 */
export async function wakeWorker() {
  // A fixed address (a server) wins; a worker on a home computer saves its tunnel address instead.
  let url = env.WORKER_WAKE_URL;
  if (!url) {
    try {
      const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, "worker_wake_url"));
      url = row?.value;
    } catch {
      return;
    }
  }
  if (!url) return;
  try {
    await fetch(url, {
      method: "POST",
      headers: { "X-Worker-Secret": env.WORKER_WAKE_SECRET ?? "" },
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    // The worker also wakes on its own schedule, so a missed ping only delays the job.
  }
}
