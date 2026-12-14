import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { db } from "@/db";
import { exportsTable, posts } from "@/db/schema";
import { HttpError, route } from "@/lib/api";
import { phoneToken, phoneUrl } from "@/lib/social/phone";

type Ctx = { params: Promise<{ id: string }> };

/** A link (and QR code) that opens this video and its caption on a phone, no sign-in needed. */
export const POST = route<Ctx>(async (req, user, { params }) => {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Export not found.");
  const exp = await db.query.exportsTable.findFirst({ where: and(eq(exportsTable.id, id), eq(exportsTable.userId, user.id)) });
  if (!exp || exp.status !== "done") throw new HttpError(404, "This export isn't ready.");
  const postId = new URL(req.url).searchParams.get("post");
  if (postId) {
    const post = await db.query.posts.findFirst({ where: and(eq(posts.id, postId), eq(posts.userId, user.id), eq(posts.exportId, exp.id)) });
    if (!post) throw new HttpError(404, "Post not found.");
  }
  const url = phoneUrl(phoneToken(exp.id, postId ?? undefined));
  const qr = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  return NextResponse.json({ url, qr });
});
