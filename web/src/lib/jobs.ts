import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { jobs, type JobType } from "@/db/schema";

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
  return job.id;
}
