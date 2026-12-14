import "server-only";
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { payments, providerPlans, type PaidPlanId } from "@/db/schema";
import { env } from "@/lib/env";
import { paidPlan } from "@/lib/pricing";
import type { BillingEvent, ProviderSubscription } from "../core";
import type { Provider } from "./types";

/*
 * Paystack: naira by card, bank transfer and USSD.
 *
 * Recurring plans can only be charged to a saved card, so monthly subscriptions are card-only.
 * Anyone can instead buy a one-month pass (or a minutes pack) with any payment channel.
 *
 * Request shapes and endpoints (initialize, verify, plan, customer, subscription enable/disable)
 * are checked against Paystack's official Node SDK (@paystack/paystack-sdk 1.2.2), which is
 * generated from its OpenAPI description. NOT YET RUN AGAINST PAYSTACK: the webhook payload
 * fields and the customer's `subscriptions` list aren't in that SDK and must be checked with
 * test keys (sk_test_...) before launch. The billing rules this feeds are shared and tested.
 */

const API = "https://api.paystack.co";

type PaystackResponse<T> = { status: boolean; message: string; data: T };

async function call<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  if (!env.PAYSTACK_SECRET_KEY) throw new Error("PAYSTACK_SECRET_KEY is not set");
  const res = await fetch(`${API}${path}`, {
    method: init?.method ?? "GET",
    headers: { Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`, "Content-Type": "application/json" },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const json = (await res.json().catch(() => null)) as PaystackResponse<T> | null;
  if (!res.ok || !json?.status) throw new Error(`Paystack ${path}: ${json?.message ?? res.status}`);
  return json.data;
}

/** The Paystack plan for one of our plans at its current naira price, created on first use. */
async function planCode(plan: PaidPlanId, amount: number): Promise<string> {
  const key = `${plan}:NGN:${amount}`;
  const found = await db.query.providerPlans.findFirst({
    where: and(eq(providerPlans.provider, "paystack"), eq(providerPlans.key, key)),
  });
  if (found) return found.providerPlanId;
  const created = await call<{ plan_code: string }>("/plan", {
    method: "POST",
    body: { name: `SavieClip ${paidPlan(plan)!.name} (₦${amount / 100})`, interval: "monthly", amount, currency: "NGN" },
  });
  await db
    .insert(providerPlans)
    .values({ provider: "paystack", key, providerPlanId: created.plan_code })
    .onConflictDoNothing();
  return created.plan_code;
}

/** Which of our plans a Paystack plan code belongs to. */
async function planFromCode(code: string | undefined): Promise<PaidPlanId | undefined> {
  if (!code) return undefined;
  const row = await db.query.providerPlans.findFirst({
    where: and(eq(providerPlans.provider, "paystack"), eq(providerPlans.providerPlanId, code)),
  });
  return row?.key.split(":")[0] as PaidPlanId | undefined;
}

type PaystackSubscription = {
  subscription_code: string;
  email_token: string;
  status: string;
  next_payment_date?: string | null;
  plan?: { plan_code?: string };
};

/** Finds the customer's live subscription to a plan, for its code and the token needed to cancel it. */
async function lookupSubscription(email: string, code: string | undefined): Promise<ProviderSubscription | undefined> {
  if (!code) return undefined;
  try {
    const customer = await call<{ customer_code: string; subscriptions?: PaystackSubscription[] }>(
      `/customer/${encodeURIComponent(email)}`,
    );
    const sub = (customer.subscriptions ?? []).find(
      (s) => s.plan?.plan_code === code && ["active", "non-renewing", "attention"].includes(s.status),
    );
    if (!sub) return undefined;
    return {
      id: sub.subscription_code,
      token: sub.email_token,
      customerId: customer.customer_code,
      periodEnd: sub.next_payment_date ? new Date(sub.next_payment_date) : undefined,
    };
  } catch {
    return undefined; // Linked later by the subscription.create webhook.
  }
}

type Charge = {
  reference: string;
  status: string;
  customer?: { email?: string; customer_code?: string };
  plan?: { plan_code?: string } | null;
};

/** A successful charge: either a checkout we started, or a renewal Paystack made. */
async function chargeSucceeded(data: Charge): Promise<BillingEvent[]> {
  const ours = await db.query.payments.findFirst({
    where: and(eq(payments.provider, "paystack"), eq(payments.reference, data.reference)),
  });
  const code = data.plan?.plan_code || undefined;
  if (ours) {
    const subscription =
      ours.kind === "subscription" && data.customer?.email ? await lookupSubscription(data.customer.email, code) : undefined;
    return [{ type: "checkout_paid", reference: data.reference, grantsFirstPeriod: true, subscription }];
  }
  const plan = await planFromCode(code);
  if (!plan || !data.customer?.email) return []; // not a SavieClip subscription charge
  return [{ type: "period_paid", paymentRef: data.reference, match: { email: data.customer.email, plan } }];
}

/** Translates a verified Paystack event. Exported for tests. */
export async function translate(event: { event: string; data: Record<string, unknown> }): Promise<BillingEvent[]> {
  const d = event.data as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- webhook JSON
  switch (event.event) {
    case "charge.success":
      return chargeSucceeded(d as Charge);
    case "subscription.create": {
      const plan = await planFromCode(d.plan?.plan_code);
      if (!plan || !d.customer?.email) return [];
      return [
        {
          type: "subscription_changed",
          match: { email: d.customer.email, plan, subscriptionId: d.subscription_code },
          subscription: {
            id: d.subscription_code,
            token: d.email_token,
            customerId: d.customer.customer_code,
            periodEnd: d.next_payment_date ? new Date(d.next_payment_date) : undefined,
          },
        },
      ];
    }
    case "invoice.update":
    case "invoice.create": {
      // A renewal invoice. Paid ones carry the charge reference, the same one charge.success
      // reports, so whichever arrives second grants nothing.
      const code = d.subscription?.subscription_code;
      if (!code || !d.paid || !d.transaction?.reference) return [];
      return [
        {
          type: "period_paid",
          paymentRef: d.transaction.reference,
          match: { subscriptionId: code },
          periodEnd: d.subscription?.next_payment_date ? new Date(d.subscription.next_payment_date) : undefined,
        },
      ];
    }
    case "invoice.payment_failed": {
      const code = d.subscription?.subscription_code;
      return code ? [{ type: "subscription_changed", match: { subscriptionId: code }, status: "past_due" }] : [];
    }
    case "subscription.not_renew":
    case "subscription.disable":
      // Either way it won't renew. Access lasts to the end of the period already paid for:
      // we never cut a plan short because of a status change.
      return d.subscription_code ? [{ type: "subscription_changed", match: { subscriptionId: d.subscription_code }, renews: false }] : [];
    default:
      return [];
  }
}

export function verifySignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature) return false;
  const expected = createHmac("sha512", secret).update(rawBody).digest();
  const given = Buffer.from(signature, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export const paystackProvider: Provider = {
  id: "paystack",
  currency: "NGN",
  kinds: ["subscription", "month_pass", "pack"],

  async checkout({ user, kind, item, amount, baseUrl }) {
    const reference = `sc_${randomUUID().replace(/-/g, "")}`;
    const plan = kind === "subscription" ? await planCode(item as PaidPlanId, amount) : undefined;
    const data = await call<{ authorization_url: string }>("/transaction/initialize", {
      method: "POST",
      body: {
        email: user.email,
        amount,
        currency: "NGN",
        reference,
        callback_url: `${baseUrl}/billing/return?provider=paystack&ref=${reference}`,
        // Paystack takes metadata as a JSON string.
        metadata: JSON.stringify({ userId: user.id, kind, item }),
        ...(plan ? { plan, channels: ["card"] } : {}),
      },
    });
    return { url: data.authorization_url, reference };
  },

  async parseWebhook(rawBody, headers) {
    if (!env.PAYSTACK_SECRET_KEY) return null;
    if (!verifySignature(rawBody, headers.get("x-paystack-signature"), env.PAYSTACK_SECRET_KEY)) return null;
    const event = JSON.parse(rawBody) as { event: string; data: Record<string, unknown> };
    // Paystack events have no id; a retry repeats the same body, so its hash identifies it.
    const eventId = createHash("sha256").update(rawBody).digest("hex");
    return { eventId, type: event.event, events: await translate(event) };
  },

  async confirm(reference) {
    const data = await call<Charge>(`/transaction/verify/${encodeURIComponent(reference)}`);
    if (data.status === "success") return chargeSucceeded(data);
    if (data.status === "failed") return [{ type: "checkout_failed", reference }];
    return []; // abandoned or still pending: the user may yet pay
  },

  async setRenewal(sub, renews, email) {
    let code = sub.providerSubscriptionId;
    let token = sub.providerToken;
    if (!code || !token) {
      const plans = await db.query.providerPlans.findMany({ where: eq(providerPlans.provider, "paystack") });
      for (const p of plans.filter((x) => x.key.startsWith(`${sub.plan}:`))) {
        const found = await lookupSubscription(email, p.providerPlanId);
        if (found) {
          code = found.id;
          token = found.token ?? null;
          break;
        }
      }
    }
    if (!code || !token) throw new Error("We couldn't find this subscription at Paystack. Please contact support.");
    await call(`/subscription/${renews ? "enable" : "disable"}`, { method: "POST", body: { code, token } });
  },
};
