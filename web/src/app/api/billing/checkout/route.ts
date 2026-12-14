import { NextResponse } from "next/server";
import { z } from "zod";
import { parseBody, route } from "@/lib/api";
import { startCheckout } from "@/lib/billing";

const body = z.object({
  kind: z.enum(["subscription", "month_pass", "pack"]),
  item: z.string().max(40),
  currency: z.enum(["NGN", "USD"]),
});

export const POST = route(async (req, user) => {
  const input = await parseBody(req, body);
  const url = await startCheckout(user, input.kind, input.item, input.currency);
  return NextResponse.json({ url });
});
