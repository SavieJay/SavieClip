import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

/*
 * "Send to my phone": a signed link to one export (and optionally the post it belongs to), so the
 * video and caption can be opened on a phone without signing in, then saved or shared to
 * WhatsApp Status, a platform we can't post to, or one whose connection is down.
 */

export const PHONE_LINK_DAYS = 7;

type Payload = { e: string; p?: string; x: number };

const sign = (body: string) => createHmac("sha256", `phone:${env.BETTER_AUTH_SECRET}`).update(body).digest().subarray(0, 18).toString("base64url");

export function phoneToken(exportId: string, postId?: string, now = Date.now()): string {
  const payload: Payload = { e: exportId, x: Math.floor(now / 1000) + PHONE_LINK_DAYS * 86400, ...(postId ? { p: postId } : {}) };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function readPhoneToken(token: string, now = Date.now()): { exportId: string; postId?: string } | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(sig);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as Payload;
    if (typeof p.e !== "string" || p.x * 1000 < now) return null;
    return { exportId: p.e, postId: p.p };
  } catch {
    return null;
  }
}

export const phoneUrl = (token: string) => `${env.BETTER_AUTH_URL}/p/${token}`;
