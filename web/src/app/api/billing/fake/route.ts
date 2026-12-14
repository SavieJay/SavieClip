import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { payments, subscriptions } from "@/db/schema";
import { HttpError, parseBody, route } from "@/lib/api";
import { applyAndSettle } from "@/lib/billing";
import { env } from "@/lib/env";

/**
 * The simulated checkout (BILLING_FAKE=true only). "pay" and "fail" finish a checkout;
 * "renew" bills the next month of a subscription, as a provider would at the renewal date.
 */
const body = z.union([
  z.object({ action: z.enum(["pay", "fail"]), reference: z.string() }),
  z.object({ action: z.literal("renew"), subscriptionId: z.string().uuid() }),
]);

export const POST = route(async (req, user) => {
  if (!env.BILLING_FAKE) throw new HttpError(404, "Not found.");
  const input = await parseBody(req, body);

  if (input.action === "renew") {
    const sub = await db.query.subscriptions.findFirst({
      where: and(eq(subscriptions.id, input.subscriptionId), eq(subscriptions.userId, user.id)),
    });
    if (!sub?.providerSubscriptionId || !sub.renews) throw new HttpError(409, "This subscription doesn't renew.");
    await applyAndSettle("fake", [
      { type: "period_paid", paymentRef: `renew_${crypto.randomUUID()}`, match: { subscriptionId: sub.providerSubscriptionId } },
    ]);
    return NextResponse.json({ ok: true });
  }

  const payment = await db.query.payments.findFirst({
    where: and(eq(payments.provider, "fake"), eq(payments.reference, input.reference), eq(payments.userId, user.id)),
  });
  if (!payment) throw new HttpError(404, "Payment not found.");
  if (input.action === "fail") {
    await applyAndSettle("fake", [{ type: "checkout_failed", reference: payment.reference }]);
  } else {
    await applyAndSettle("fake", [
      {
        type: "checkout_paid",
        reference: payment.reference,
        grantsFirstPeriod: true,
        subscription: payment.kind === "subscription" ? { id: `fake_sub_${payment.reference}` } : undefined,
      },
    ]);
  }
  return NextResponse.json({ ok: true });
});
