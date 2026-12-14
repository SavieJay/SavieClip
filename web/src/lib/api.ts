import "server-only";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { db } from "@/db";
import { clips, projects } from "@/db/schema";
import { getUser, type SessionUser } from "./auth";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const fail = (status: number, message: string) => NextResponse.json({ error: message }, { status });

/** Wraps a route handler: signed-in user required, HttpErrors become JSON responses. */
export function route<C>(handler: (req: Request, user: SessionUser, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C) => {
    const user = await getUser();
    if (!user) return fail(401, "Please sign in.");
    try {
      return await handler(req, user, ctx);
    } catch (err) {
      if (err instanceof HttpError) return fail(err.status, err.message);
      console.error(err);
      return fail(500, "Something went wrong. Please try again.");
    }
  };
}

export async function parseBody<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  const json = await req.json().catch(() => null);
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request");
  return parsed.data;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function ownedProject(userId: string, id: string) {
  if (!UUID.test(id)) throw new HttpError(404, "Project not found.");
  const project = await db.query.projects.findFirst({ where: and(eq(projects.id, id), eq(projects.userId, userId)) });
  if (!project) throw new HttpError(404, "Project not found.");
  return project;
}

export async function ownedClip(userId: string, id: string) {
  if (!UUID.test(id)) throw new HttpError(404, "Clip not found.");
  const [row] = await db
    .select({ clip: clips, project: projects })
    .from(clips)
    .innerJoin(projects, eq(clips.projectId, projects.id))
    .where(and(eq(clips.id, id), eq(projects.userId, userId)));
  if (!row) throw new HttpError(404, "Clip not found.");
  return row;
}
