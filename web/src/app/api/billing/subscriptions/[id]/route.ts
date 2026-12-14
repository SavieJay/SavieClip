import { NextResponse } from "next/server";
import { z } from "zod";
import { parseBody, route } from "@/lib/api";
import { setRenewal } from "@/lib/billing";

type Ctx = { params: Promise<{ id: string }> };

/** One-click cancel ({ renews: false }) and resume ({ renews: true }). */
export const PATCH = route<Ctx>(async (req, user, { params }) => {
  const { renews } = await parseBody(req, z.object({ renews: z.boolean() }));
  const sub = await setRenewal(user, (await params).id, renews);
  return NextResponse.json({ renews: sub.renews, currentPeriodEnd: sub.currentPeriodEnd.toISOString() });
});
