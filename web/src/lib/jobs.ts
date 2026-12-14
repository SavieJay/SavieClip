import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { jobs, type JobType } from "@/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Queues work for the video worker and wakes it with NOTIFY. Pass `tx` to enqueue inside a transaction. */
export async function enqueue(type: JobType, payload: Record<string, unknown>, tx?: Tx) {
  const runner = tx ?? db;
  const [job] = await runner.insert(jobs).values({ type, payload }).returning({ id: jobs.id });
  await runner.execute(sql`select pg_notify('jobs', ${type})`);
  return job.id;
}
