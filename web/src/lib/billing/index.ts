import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { payments, subscriptions, users, type PaymentKind } from "@/db/schema";
import { HttpError } from "@/lib/api";
import { env } from "@/lib/env";
import { minorUnits, pack, paidPlan } from "@/lib/pricing";
import { applyEvents, type BillingEvent, type StoppedRenewal } from "./core";
import { providerById, providerFor } from "./providers";

export { activePlan, ensureFreeTopUp, liveSubscriptions } from "./core";

/** Which checkouts are possible in a currency right now (none if the provider isn't set up). */
export function checkoutKinds(currency: "NGN" | "USD"): PaymentKind[] {
  return providerFor(currency)?.kinds ?? [];
}

export async function startCheckout(
  user: { id: string; email: string; name: string },
  kind: PaymentKind,
  item: string,
  currency: "NGN" | "USD",
) {
  const provider = providerFor(currency);
  if (!provider || !provider.kinds.includes(kind)) {
    throw new HttpError(503, currency === "NGN" ? "Naira payments aren't available yet." : "Dollar payments aren't available yet.");
  }
  const priced = kind === "pack" ? pack(item) : paidPlan(item);
  if (!priced) throw new HttpError(400, "That plan doesn't exist.");
  const amount = minorUnits(priced.price[currency]);
  const label =
    kind === "pack"
      ? `SavieClip: ${pack(item)!.minutes} export minutes`
      : `SavieClip ${paidPlan(item)!.name}${kind === "month_pass" ? " (one month)" : " (monthly)"}`;
  const { url, reference } = await provider.checkout({ user, kind, item, label, amount, baseUrl: env.BETTER_AUTH_URL });
  await db.insert(payments).values({ userId: user.id, provider: provider.id, kind, item, currency, amount, reference });
  return url;
}

/** Applies events, then stops at the provider any renewals the new purchase replaced. */
export async function applyAndSettle(providerId: "paystack" | "stripe" | "fake", events: BillingEvent[]) {
  const stopped = await applyEvents(providerId, events);
  await stopAtProviders(stopped);
}

export async function stopAtProviders(stopped: StoppedRenewal[]) {
  for (const sub of stopped) {
    if (sub.kind === "pass" || sub.provider === "fake") continue; // nothing to stop at a provider
    try {
      const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, sub.userId));
      await providerById(sub.provider, sub.currency)?.setRenewal(sub, false, user.email);
    } catch (err) {
      // Logged for follow-up. The plan is already marked as not renewing here, and a renewal
      // charge would still grant its minutes, so the customer never pays for nothing.
      console.error(`Could not stop renewal of subscription ${sub.id} at ${sub.provider}`, err);
    }
  }
}

/** Confirms a checkout when the user returns from the provider, without waiting for the webhook. */
export async function confirmCheckout(userId: string, providerId: "paystack" | "stripe" | "fake", reference: string) {
  const payment = await db.query.payments.findFirst({
    where: and(eq(payments.provider, providerId), eq(payments.reference, reference), eq(payments.userId, userId)),
  });
  if (!payment) throw new HttpError(404, "We couldn't find that payment.");
  if (payment.status === "pending") {
    const provider = providerById(providerId, payment.currency);
    if (provider) await applyAndSettle(providerId, await provider.confirm(reference));
  }
  return db.query.payments.findFirst({ where: eq(payments.id, payment.id) });
}

/** One-click cancel, and resume. Cancelling keeps the plan to the end of the period, and every minute. */
export async function setRenewal(user: { id: string; email: string }, subscriptionId: string, renews: boolean) {
  const sub = await db.query.subscriptions.findFirst({
    where: and(eq(subscriptions.id, subscriptionId), eq(subscriptions.userId, user.id)),
  });
  if (!sub) throw new HttpError(404, "Subscription not found.");
  if (sub.kind === "pass") throw new HttpError(409, "A one-month pass doesn't renew, so there's nothing to cancel.");
  if (sub.renews === renews) return sub;
  if (renews && (sub.status === "canceled" || sub.currentPeriodEnd.getTime() < Date.now())) {
    throw new HttpError(409, "This plan has ended. Choose a plan to start a new one.");
  }
  const provider = providerById(sub.provider, sub.currency);
  if (!provider) throw new HttpError(503, "Payments aren't available right now. Please try again later.");
  await provider.setRenewal(sub, renews, user.email);
  const [updated] = await db
    .update(subscriptions)
    .set({ renews, canceledAt: renews ? null : new Date(), updatedAt: new Date() })
    .where(eq(subscriptions.id, sub.id))
    .returning();
  return updated;
}
