import { NextResponse } from "next/server";
import { z } from "zod";
import { fail, HttpError } from "@/lib/api";
import { decide } from "@/lib/approval";

type Ctx = { params: Promise<{ token: string }> };

const body = z.object({
  approve: z.boolean(),
  name: z.string().max(80).default(""),
  note: z.string().max(1000).default(""),
});

/** The reviewer's decision. No sign-in: the signed link is the permission. */
export async function POST(req: Request, { params }: Ctx) {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "Invalid request");
  try {
    const status = await decide((await params).token, parsed.data);
    return NextResponse.json({ status });
  } catch (err) {
    if (err instanceof HttpError) return fail(err.status, err.message);
    console.error(err);
    return fail(500, "Something went wrong. Please try again.");
  }
}
