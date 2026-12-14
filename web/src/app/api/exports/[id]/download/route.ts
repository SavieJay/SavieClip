import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { clips, exportsTable } from "@/db/schema";
import { HttpError, route } from "@/lib/api";
import { storage } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

/** Sends the browser to a short-lived link for the finished file. */
export const GET = route<Ctx>(async (_req, user, { params }) => {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Export not found.");
  const [row] = await db
    .select({ exp: exportsTable, title: clips.title })
    .from(exportsTable)
    .innerJoin(clips, eq(exportsTable.clipId, clips.id))
    .where(and(eq(exportsTable.id, id), eq(exportsTable.userId, user.id)));
  if (!row || row.exp.status !== "done" || !row.exp.outputKey) throw new HttpError(404, "This export isn't ready.");
  const slug = row.title.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "clip";
  const name = `${slug}-${row.exp.aspect.replace(":", "x")}.mp4`;
  return NextResponse.redirect(new URL(await storage().readUrl(row.exp.outputKey, { downloadName: name }), _req.url), 303);
});
