import "server-only";
import Stripe from "stripe";
import type { PaidPlanId } from "@/db/schema";
import { env } from "@/lib/env";
import { paidPlan } from "@/lib/pricing";
import type { BillingEvent } from "../core";
import type { Provider } from "./types";

let client: Stripe | undefined;
function stripe() {
  if (!env.STRIPE_SECRET_KEY) throw new Error("STRIPE_SECRET_KEY is not set");
  client ??= new Stripe(env.STRIPE_SECRET_KEY);
  return client;
}

const idOf = (x: string | { id: string } | null | undefined) => (typeof x === "string" ? x : x?.id);

function statusOf(s: Stripe.Subscription.Status): "active" | "past_due" | "canceled" | undefined {
  if (s === "active" || s === "trialing") return "active";
  if (s === "past_due" || s === "unpaid") return "past_due";
  if (s === "canceled" || s === "incomplete_expired") return "canceled";
  return undefined; // "incomplete", "paused": leave as is
}

function periodEnd(sub: Stripe.Subscription): Date | undefined {
  const end = sub.items.data[0]?.current_period_end;
  return end ? new Date(end * 1000) : undefined;
}

/** A paid invoice, first or renewal, as a period payment. */
export function invoicePaid(invoice: Stripe.Invoice): BillingEvent[] {
  const details = invoice.parent?.subscription_details;
  const subscriptionId = idOf(details?.subscription);
  if (!subscriptionId) return []; // a one-off invoice, not a subscription
  const meta = details?.metadata ?? {};
  const line = invoice.lines.data[0];
  const plan = paidPlan(meta.plan ?? "");
  return [
    {
      type: "period_paid",
      paymentRef: invoice.id!,
      match: { subscriptionId },
      periodEnd: line?.period?.end ? new Date(line.period.end * 1000) : undefined,
      create:
        meta.userId && plan
          ? { userId: meta.userId, plan: plan.id as PaidPlanId, currency: "USD", amount: invoice.amount_paid, customerId: idOf(invoice.customer) }
          : undefined,
      subscription: { id: subscriptionId, customerId: idOf(invoice.customer) },
    },
  ];
}

/** Translates a verified Stripe event. Exported for tests. */
export function translate(event: Stripe.Event): BillingEvent[] {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const s = event.data.object;
      if (!s.metadata?.kind) return []; // not a SavieClip checkout (the Stripe account may sell other things)
      if (s.payment_status === "unpaid") return []; // paid later by bank debit: wait for async_payment_succeeded
      const subId = idOf(s.subscription);
      return [
        {
          type: "checkout_paid",
          reference: s.id,
          // A subscription's first period is granted by its first invoice.paid.
          grantsFirstPeriod: s.mode === "payment",
          subscription: subId ? { id: subId, customerId: idOf(s.customer) } : undefined,
        },
      ];
    }
    case "checkout.session.async_payment_failed":
    case "checkout.session.expired":
      return event.data.object.metadata?.kind ? [{ type: "checkout_failed", reference: event.data.object.id }] : [];
    case "invoice.paid":
      return invoicePaid(event.data.object);
    case "invoice.payment_failed": {
      const subId = idOf(event.data.object.parent?.subscription_details?.subscription);
      return subId ? [{ type: "subscription_changed", match: { subscriptionId: subId }, status: "past_due" }] : [];
    }
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const sub = event.data.object;
      return [
        {
          type: "subscription_changed",
          match: { subscriptionId: sub.id },
          renews: event.type === "customer.subscription.deleted" ? false : !sub.cancel_at_period_end && !sub.cancel_at,
          status: event.type === "customer.subscription.deleted" ? "canceled" : statusOf(sub.status),
          periodEnd: periodEnd(sub),
        },
      ];
    }
    default:
      return [];
  }
}

export const stripeProvider: Provider = {
  id: "stripe",
  currency: "USD",
  kinds: ["subscription", "pack"],

  async checkout({ user, kind, item, label, amount, baseUrl }) {
    const recurring = kind === "subscription";
    const session = await stripe().checkout.sessions.create({
      mode: recurring ? "subscription" : "payment",
      customer_email: user.email,
      client_reference_id: user.id,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: amount,
            product_data: { name: label },
            ...(recurring ? { recurring: { interval: "month" as const } } : {}),
          },
        },
      ],
      metadata: { userId: user.id, kind, item },
      ...(recurring ? { subscription_data: { metadata: { userId: user.id, plan: item } } } : {}),
      success_url: `${baseUrl}/billing/return?provider=stripe&ref={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/billing?checkout=cancelled`,
    });
    if (!session.url) throw new Error("Stripe did not return a checkout URL");
    return { url: session.url, reference: session.id };
  },

  async parseWebhook(rawBody, headers) {
    const sig = headers.get("stripe-signature");
    if (!sig || !env.STRIPE_WEBHOOK_SECRET) return null;
    let event: Stripe.Event;
    try {
      event = stripe().webhooks.constructEvent(rawBody, sig, env.STRIPE_WEBHOOK_SECRET);
    } catch {
      return null;
    }
    return { eventId: event.id, type: event.type, events: translate(event) };
  },

  async confirm(reference) {
    const s = await stripe().checkout.sessions.retrieve(reference, { expand: ["subscription.latest_invoice"] });
    if (s.payment_status === "unpaid") return [];
    const sub = typeof s.subscription === "object" ? s.subscription : null;
    const events: BillingEvent[] = [
      {
        type: "checkout_paid",
        reference: s.id,
        grantsFirstPeriod: s.mode === "payment",
        subscription: sub ? { id: sub.id, customerId: idOf(s.customer), periodEnd: periodEnd(sub) } : undefined,
      },
    ];
    const invoice = sub && typeof sub.latest_invoice === "object" ? sub.latest_invoice : null;
    if (invoice?.status === "paid") events.push(...invoicePaid(invoice));
    return events;
  },

  async setRenewal(sub, renews) {
    if (!sub.providerSubscriptionId) throw new Error("This subscription isn't linked to Stripe yet.");
    await stripe().subscriptions.update(sub.providerSubscriptionId, { cancel_at_period_end: !renews });
  },
};
