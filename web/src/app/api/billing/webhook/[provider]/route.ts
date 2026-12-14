import { NextResponse } from "next/server";
import { db } from "@/db";
import { stopAtProviders } from "@/lib/billing";
import { applyEvents, recordEvent } from "@/lib/billing/core";
import { providerById } from "@/lib/billing/providers";

type Ctx = { params: Promise<{ provider: string }> };

/**
 * Payment webhooks. The event is recorded and applied in one transaction: if applying fails,
 * nothing is recorded, we answer 500 and the provider retries later. A repeat is a no-op.
 */
export async function POST(req: Request, { params }: Ctx) {
  const name = (await params).provider;
  if (name !== "paystack" && name !== "stripe") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const provider = providerById(name);
  if (!provider) return NextResponse.json({ error: "Not configured" }, { status: 503 });

  const raw = await req.text();
  const parsed = await provider.parseWebhook(raw, req.headers).catch((err) => {
    console.error(`${name} webhook could not be read`, err);
    return undefined;
  });
  if (parsed === null) return NextResponse.json({ error: "Bad signature" }, { status: 401 });
  if (parsed === undefined) return NextResponse.json({ error: "Could not process" }, { status: 500 });

  try {
    const stopped = await db.transaction(async (tx) => {
      const fresh = await recordEvent(tx, name, parsed.eventId, parsed.type, JSON.parse(raw));
      return fresh ? applyEvents(name, parsed.events, tx) : [];
    });
    await stopAtProviders(stopped);
  } catch (err) {
    console.error(`${name} webhook ${parsed.type} failed`, err);
    return NextResponse.json({ error: "Could not process" }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
