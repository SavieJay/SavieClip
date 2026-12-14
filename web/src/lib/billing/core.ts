import "server-only";
import { and, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  billingEvents,
  creditLedger,
  payments,
  subscriptions,
  users,
  type BillingProvider,
  type PaidPlanId,
} from "@/db/schema";
import { PLAN_RANK, pack, paidPlan, type Plan } from "@/lib/pricing";

/*
 * Billing rules, the same for every payment provider:
 *
 * - Minutes are granted once per payment. Every grant is keyed by the provider's reference for
 *   that payment, and the ledger's unique (reason, ref_id) makes a second grant impossible,
 *   however many times a webhook is delivered or a return page is reloaded.
 * - Minutes never expire, including after cancelling.
 * - The plan's other benefits (no corner mark) last until the end of the period paid for.
 * - Buying a different plan stops the old one renewing. Both payments' minutes are kept,
 *   so changing plan never wastes money and needs no proration.
 */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Provider-neutral events. Each provider adapter turns its webhooks into these. */
export type BillingEvent =
  | {
      /** A checkout we started was paid. */
      type: "checkout_paid";
      reference: string;
      /** False when the provider reports the first period's payment separately (Stripe's first invoice). */
      grantsFirstPeriod: boolean;
      subscription?: ProviderSubscription;
    }
  | { type: "checkout_failed"; reference: string }
  | {
      /** A subscription period was paid: the first one (Stripe) or a renewal (both). */
      type: "period_paid";
      /** The provider's id for this payment (Stripe invoice id, Paystack transaction reference). */
      paymentRef: string;
      match: SubscriptionMatch;
      periodEnd?: Date;
      /** Enough to create the subscription if this arrives before the checkout event. */
      create?: { userId: string; plan: PaidPlanId; currency: "NGN" | "USD"; amount: number; customerId?: string };
      subscription?: ProviderSubscription;
    }
  | {
      type: "subscription_changed";
      match: SubscriptionMatch;
      renews?: boolean;
      status?: "active" | "past_due" | "canceled";
      periodEnd?: Date;
      subscription?: ProviderSubscription;
    };

export type ProviderSubscription = { id: string; token?: string; customerId?: string; periodEnd?: Date };

/** How to find our subscription row: by the provider's id, or (Paystack) by customer email and plan. */
export type SubscriptionMatch = { subscriptionId?: string; email?: string; plan?: PaidPlanId };

/** How long a plan stays on while the provider retries a failed renewal. */
const GRACE_MS = 3 * 24 * 3600 * 1000;
const MONTH_MS = 30 * 24 * 3600 * 1000;

const minutesOf = (plan: PaidPlanId) => paidPlan(plan)!.exportMinutes;

function addMonth(from: Date): Date {
  const d = new Date(from);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d;
}

async function grant(tx: Tx, userId: string, seconds: number, reason: "plan_grant" | "pack", refId: string) {
  await tx
    .insert(creditLedger)
    .values({ userId, delta: seconds, reason, refId })
    .onConflictDoNothing({ target: [creditLedger.reason, creditLedger.refId] });
}

/**
 * Records a webhook as handled. Returns false if it was handled before. Call inside the
 * transaction that applies it, so a failure part-way lets the provider's retry try again.
 */
export async function recordEvent(tx: Tx, provider: BillingProvider, eventId: string, type: string, payload: unknown) {
  const rows = await tx
    .insert(billingEvents)
    .values({ provider, eventId, type, payload: payload as object })
    .onConflictDoNothing({ target: [billingEvents.provider, billingEvents.eventId] })
    .returning({ id: billingEvents.id });
  return rows.length > 0;
}

/**
 * Applies events in one transaction. Returns subscriptions whose renewal was stopped because
 * a new plan was bought: the caller stops them at the provider too, after the commit.
 */
export async function applyEvents(provider: BillingProvider, events: BillingEvent[], tx?: Tx): Promise<StoppedRenewal[]> {
  const run = async (t: Tx) => {
    const stopped: StoppedRenewal[] = [];
    for (const e of events) stopped.push(...(await applyEvent(t, provider, e)));
    return stopped;
  };
  return tx ? run(tx) : db.transaction(run);
}

async function findSubscription(tx: Tx, provider: BillingProvider, m: SubscriptionMatch) {
  if (m.subscriptionId) {
    const [row] = await tx
      .select()
      .from(subscriptions)
      .where(and(eq(subscriptions.provider, provider), eq(subscriptions.providerSubscriptionId, m.subscriptionId)));
    if (row) return row;
  }
  if (m.email && m.plan) {
    const [row] = await tx
      .select({ s: subscriptions })
      .from(subscriptions)
      .innerJoin(users, eq(users.id, subscriptions.userId))
      .where(
        and(
          eq(subscriptions.provider, provider),
          eq(subscriptions.plan, m.plan),
          eq(subscriptions.renews, true),
          sql`lower(${users.email}) = lower(${m.email})`,
          // Only rows not yet tied to a different provider subscription.
          m.subscriptionId
            ? sql`(${subscriptions.providerSubscriptionId} is null or ${subscriptions.providerSubscriptionId} = ${m.subscriptionId})`
            : sql`true`,
        ),
      )
      .orderBy(desc(subscriptions.createdAt))
      .limit(1);
    if (row) return row.s;
  }
  return undefined;
}

/** Fills in provider ids we didn't have yet (Paystack sends them in a separate event). */
function linkFields(sub: ProviderSubscription | undefined) {
  if (!sub) return {};
  return {
    providerSubscriptionId: sub.id,
    ...(sub.token ? { providerToken: sub.token } : {}),
    ...(sub.customerId ? { providerCustomerId: sub.customerId } : {}),
  };
}

/** Other plans stop renewing once a new one is paid for; their minutes are already the user's. */
async function stopOtherRenewals(tx: Tx, userId: string, keepId: string) {
  return tx
    .update(subscriptions)
    .set({ renews: false, canceledAt: new Date(), updatedAt: new Date() })
    .where(and(eq(subscriptions.userId, userId), ne(subscriptions.id, keepId), eq(subscriptions.renews, true)))
    .returning();
}

/** A subscription whose renewal was stopped here and must also be stopped at its provider. */
export type StoppedRenewal = typeof subscriptions.$inferSelect;

async function applyEvent(tx: Tx, provider: BillingProvider, e: BillingEvent): Promise<StoppedRenewal[]> {
  if (e.type === "checkout_failed") {
    await tx
      .update(payments)
      .set({ status: "failed" })
      .where(and(eq(payments.provider, provider), eq(payments.reference, e.reference), eq(payments.status, "pending")));
    return [];
  }

  if (e.type === "checkout_paid") {
    const [payment] = await tx
      .select()
      .from(payments)
      .where(and(eq(payments.provider, provider), eq(payments.reference, e.reference)))
      .for("update");
    if (!payment) throw new Error(`Unknown ${provider} payment ${e.reference}`);
    const firstTime = payment.status !== "paid";
    if (firstTime) {
      await tx.update(payments).set({ status: "paid", paidAt: new Date() }).where(eq(payments.id, payment.id));
    }

    if (payment.kind === "pack") {
      const p = pack(payment.item);
      if (p) await grant(tx, payment.userId, p.minutes * 60, "pack", `${provider}:${e.reference}`);
      return [];
    }

    const plan = payment.item as PaidPlanId;
    if (payment.kind === "month_pass") {
      if (!firstTime) return [];
      // A pass adds a month on top of any pass already running for the same plan.
      const [running] = await tx
        .select()
        .from(subscriptions)
        .where(
          and(
            eq(subscriptions.userId, payment.userId),
            eq(subscriptions.plan, plan),
            eq(subscriptions.provider, provider),
            eq(subscriptions.kind, "pass"),
            sql`${subscriptions.currentPeriodEnd} > now()`,
          ),
        )
        .orderBy(desc(subscriptions.currentPeriodEnd))
        .limit(1);
      let keepId: string;
      if (running) {
        await tx
          .update(subscriptions)
          .set({ currentPeriodEnd: new Date(running.currentPeriodEnd.getTime() + MONTH_MS), updatedAt: new Date() })
          .where(eq(subscriptions.id, running.id));
        keepId = running.id;
      } else {
        const [row] = await tx
          .insert(subscriptions)
          .values({
            userId: payment.userId,
            provider,
            plan,
            currency: payment.currency,
            amount: payment.amount,
            kind: "pass",
            renews: false,
            currentPeriodEnd: new Date(Date.now() + MONTH_MS),
          })
          .returning({ id: subscriptions.id });
        keepId = row.id;
      }
      await grant(tx, payment.userId, minutesOf(plan) * 60, "plan_grant", `${provider}:${e.reference}`);
      return stopOtherRenewals(tx, payment.userId, keepId);
    }

    // A recurring subscription.
    let sub = e.subscription ? await findSubscription(tx, provider, { subscriptionId: e.subscription.id }) : undefined;
    if (!sub) {
      // Created on an earlier delivery of this checkout, before the provider's ids were known?
      const [earlier] = await tx
        .select()
        .from(subscriptions)
        .where(and(eq(subscriptions.userId, payment.userId), eq(subscriptions.plan, plan), eq(subscriptions.provider, provider),
          isNull(subscriptions.providerSubscriptionId), eq(subscriptions.renews, true), sql`${subscriptions.createdAt} >= ${payment.createdAt}`))
        .limit(1);
      sub = earlier;
    }
    const periodEnd = e.subscription?.periodEnd ?? addMonth(new Date());
    if (sub) {
      await tx
        .update(subscriptions)
        .set({ ...linkFields(e.subscription), updatedAt: new Date() })
        .where(eq(subscriptions.id, sub.id));
    } else {
      [sub] = await tx
        .insert(subscriptions)
        .values({
          userId: payment.userId,
          provider,
          plan,
          currency: payment.currency,
          amount: payment.amount,
          currentPeriodEnd: periodEnd,
          ...linkFields(e.subscription),
        })
        .returning();
    }
    if (e.grantsFirstPeriod) {
      await grant(tx, payment.userId, minutesOf(plan) * 60, "plan_grant", `${provider}:${e.reference}`);
    }
    return stopOtherRenewals(tx, payment.userId, sub.id);
  }

  if (e.type === "period_paid") {
    let sub = await findSubscription(tx, provider, e.match);
    if (!sub && e.create) {
      [sub] = await tx
        .insert(subscriptions)
        .values({
          userId: e.create.userId,
          provider,
          plan: e.create.plan,
          currency: e.create.currency,
          amount: e.create.amount,
          currentPeriodEnd: e.periodEnd ?? addMonth(new Date()),
          providerCustomerId: e.create.customerId,
          providerSubscriptionId: e.match.subscriptionId,
        })
        .onConflictDoNothing()
        .returning();
      sub ??= await findSubscription(tx, provider, e.match);
    }
    if (!sub) throw new Error(`No ${provider} subscription for payment ${e.paymentRef}`);
    const extended = e.periodEnd ?? addMonth(new Date(Math.max(Date.now(), sub.currentPeriodEnd.getTime())));
    const ref = `${provider}:${e.paymentRef}`;
    const [already] = await tx
      .select({ id: creditLedger.id })
      .from(creditLedger)
      .where(and(eq(creditLedger.reason, "plan_grant"), eq(creditLedger.refId, ref)));
    await tx
      .update(subscriptions)
      .set({
        status: "active",
        ...(already ? {} : { currentPeriodEnd: extended }),
        ...linkFields(e.subscription),
        updatedAt: new Date(),
      })
      .where(eq(subscriptions.id, sub.id));
    await grant(tx, sub.userId, minutesOf(sub.plan) * 60, "plan_grant", ref);
    return [];
  }

  // subscription_changed
  const sub = await findSubscription(tx, provider, e.match);
  if (!sub) return []; // Not ours, or the checkout event that creates it hasn't arrived yet.
  await tx
    .update(subscriptions)
    .set({
      ...(e.renews !== undefined ? { renews: e.renews, canceledAt: e.renews ? null : sub.canceledAt ?? new Date() } : {}),
      ...(e.status ? { status: e.status } : {}),
      ...(e.periodEnd ? { currentPeriodEnd: e.periodEnd } : {}),
      ...linkFields(e.subscription),
      updatedAt: new Date(),
    })
    .where(eq(subscriptions.id, sub.id));
  return [];
}

// ---------------------------------------------------------------------------
// Reading a user's plan

export type ActivePlan = {
  plan: Plan["id"];
  subscription: typeof subscriptions.$inferSelect | null;
};

function isLive(s: typeof subscriptions.$inferSelect, now = Date.now()) {
  if (s.status === "canceled") return false;
  const end = s.currentPeriodEnd.getTime() + (s.status === "past_due" ? GRACE_MS : 0);
  return end > now;
}

/** The plan a user has right now: the highest plan among their live subscriptions, else Free. */
export async function activePlan(userId: string, tx?: Tx): Promise<ActivePlan> {
  const rows = await (tx ?? db).select().from(subscriptions).where(eq(subscriptions.userId, userId));
  const live = rows.filter((s) => isLive(s)).sort((a, b) => PLAN_RANK[b.plan] - PLAN_RANK[a.plan]);
  return live[0] ? { plan: live[0].plan, subscription: live[0] } : { plan: "free", subscription: null };
}

/** Every live subscription, for the billing page. */
export async function liveSubscriptions(userId: string) {
  const rows = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).orderBy(desc(subscriptions.createdAt));
  return rows.filter((s) => isLive(s));
}

export const FREE_MONTHLY_SECONDS = 15 * 60;

/**
 * Free users are topped back up to 15 minutes at the start of each month (UTC). Free minutes
 * don't pile up, but minutes someone paid for are never touched. Safe to call on every page view.
 */
export async function ensureFreeTopUp(userId: string) {
  const month = new Date().toISOString().slice(0, 7);
  const ref = `${userId}:${month}`;
  await db.transaction(async (tx) => {
    // The same lock as exports, so a top-up and a spend never interleave.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${userId}))`);
    const [done] = await tx
      .select({ id: creditLedger.id })
      .from(creditLedger)
      .where(and(eq(creditLedger.reason, "free_monthly"), eq(creditLedger.refId, ref)));
    if (done) return;
    const { plan } = await activePlan(userId, tx);
    if (plan !== "free") return;
    // The month someone signs up, the signup allowance is that month's minutes.
    const [signup] = await tx
      .select({ at: creditLedger.createdAt })
      .from(creditLedger)
      .where(and(eq(creditLedger.userId, userId), eq(creditLedger.reason, "signup_bonus")));
    if (signup && signup.at.toISOString().slice(0, 7) === month) return;
    const [{ balance }] = await tx
      .select({ balance: sql<number>`coalesce(sum(${creditLedger.delta}), 0)::int` })
      .from(creditLedger)
      .where(eq(creditLedger.userId, userId));
    const delta = Math.max(0, FREE_MONTHLY_SECONDS - balance);
    // Record the month even when nothing is added, so it's checked once.
    await tx.insert(creditLedger).values({ userId, delta, reason: "free_monthly", refId: ref }).onConflictDoNothing();
  });
}
