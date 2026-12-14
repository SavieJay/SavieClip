import { NextResponse } from "next/server";
import { HttpError, ownedClip, route } from "@/lib/api";
import { requestApproval } from "@/lib/approval";

type Ctx = { params: Promise<{ id: string }> };

/** Send a clip for approval: returns the link to share with whoever approves. */
export const POST = route<Ctx>(async (_req, user, { params }) => {
  const { clip } = await ownedClip(user.id, (await params).id);
  if (clip.deleted) throw new HttpError(404, "Clip not found.");
  if (clip.previewStatus !== "ready") throw new HttpError(409, "Wait for the preview to finish, so there's something to review.");
  const url = await requestApproval(clip.id);
  return NextResponse.json({ url });
});
