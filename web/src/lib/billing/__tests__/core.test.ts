import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool } from "@/db";
import { creditLedger, payments, profiles, subscriptions, users, type PaymentKind } from "@/db/schema";
import { activePlan, applyEvents, ensureFreeTopUp, type BillingEvent } from "../core";

const dbUp = await pool.query("select 1 from payments limit 1").then(
  () => true,
  () => false,
);

afterAll(() => pool.end());

async function makeUser() {
  const id = `u_${randomUUID().slice(0, 8)}`;
  const email = `${id}@example.com`;
  await db.insert(users).values({ id, name: "Test", email });
  await db.insert(profiles).values({ userId: id });
  return { id, email };
}

async function makePayment(userId: string, kind: PaymentKind, item: string, provider: "paystack" | "stripe" = "paystack") {
  const reference = `ref_${randomUUID().slice(0, 12)}`;
  await db
    .insert(payments)
    .values({ userId, provider, kind, item, currency: provider === "paystack" ? "NGN" : "USD", amount: 100, reference });
  return reference;
}

async function balance(userId: string) {
  const [r] = await db
    .select({ b: sql<number>`coalesce(sum(${creditLedger.delta}), 0)::int` })
    .from(creditLedger)
    .where(eq(creditLedger.userId, userId));
  return r.b;
}

const subsOf = (userId: string) => db.select().from(subscriptions).where(eq(subscriptions.userId, userId));

describe.skipIf(!dbUp)("billing rules", () => {
  it("grants a pack once, however many times the payment is reported", async () => {
    const u = await makeUser();
    const ref = await makePayment(u.id, "pack", "m60");
    const paid: BillingEvent = { type: "checkout_paid", reference: ref, grantsFirstPeriod: true };
    await applyEvents("paystack", [paid]);
    await applyEvents("paystack", [paid]);
    await applyEvents("paystack", [paid, paid]);
    expect(await balance(u.id)).toBe(60 * 60);
    expect((await activePlan(u.id)).plan).toBe("free"); // packs are minutes, not a plan
  });

  it("Paystack-style subscription: linked later; a renewal reported twice grants once", async () => {
    const u = await makeUser();
    const ref = await makePayment(u.id, "subscription", "creator");
    await applyEvents("paystack", [{ type: "checkout_paid", reference: ref, grantsFirstPeriod: true }]);
    expect(await balance(u.id)).toBe(120 * 60);
    let [sub] = await subsOf(u.id);
    expect(sub.providerSubscriptionId).toBeNull();
    expect((await activePlan(u.id)).plan).toBe("creator");

    // subscription.create arrives with the codes we need to cancel it later.
    const next = new Date(Date.now() + 30 * 864e5);
    await applyEvents("paystack", [
      {
        type: "subscription_changed",
        match: { email: u.email.toUpperCase(), plan: "creator", subscriptionId: "SUB_1" + u.id },
        subscription: { id: "SUB_1" + u.id, token: "tok", customerId: "CUS_1", periodEnd: next },
      },
    ]);
    [sub] = await subsOf(u.id);
    expect(sub.providerSubscriptionId).toBe("SUB_1" + u.id);
    expect(sub.providerToken).toBe("tok");

    // A renewal: charge.success (matched by email and plan) and invoice.update (by code) share a reference.
    const renewal = `T_${randomUUID().slice(0, 8)}`;
    await applyEvents("paystack", [{ type: "period_paid", paymentRef: renewal, match: { email: u.email, plan: "creator" } }]);
    const endAfterFirst = (await subsOf(u.id))[0].currentPeriodEnd.getTime();
    await applyEvents("paystack", [{ type: "period_paid", paymentRef: renewal, match: { subscriptionId: "SUB_1" + u.id } }]);
    expect(await balance(u.id)).toBe(2 * 120 * 60);
    expect((await subsOf(u.id))[0].currentPeriodEnd.getTime()).toBe(endAfterFirst);
  });

  it("Stripe-style: first invoice before checkout completes still grants exactly one period", async () => {
    const u = await makeUser();
    const session = await makePayment(u.id, "subscription", "pro", "stripe");
    const subId = `sub_${u.id}`;
    const invoice: BillingEvent = {
      type: "period_paid",
      paymentRef: `in_${u.id}`,
      match: { subscriptionId: subId },
      periodEnd: new Date(Date.now() + 30 * 864e5),
      create: { userId: u.id, plan: "pro", currency: "USD", amount: 2400 },
    };
    await applyEvents("stripe", [invoice]);
    await applyEvents("stripe", [{ type: "checkout_paid", reference: session, grantsFirstPeriod: false, subscription: { id: subId } }]);
    await applyEvents("stripe", [invoice]);
    expect(await balance(u.id)).toBe(400 * 60);
    expect(await subsOf(u.id)).toHaveLength(1);
    expect((await activePlan(u.id)).plan).toBe("pro");
  });

  it("changing plan stops the old renewal and keeps both payments' minutes", async () => {
    const u = await makeUser();
    const first = await makePayment(u.id, "subscription", "creator");
    await applyEvents("paystack", [{ type: "checkout_paid", reference: first, grantsFirstPeriod: true }]);
    const second = await makePayment(u.id, "subscription", "ministry");
    const stopped = await applyEvents("paystack", [{ type: "checkout_paid", reference: second, grantsFirstPeriod: true }]);
    expect(stopped.map((s) => s.plan)).toEqual(["creator"]);
    expect(await balance(u.id)).toBe((120 + 1000) * 60);
    expect((await activePlan(u.id)).plan).toBe("ministry");
    const subs = await subsOf(u.id);
    expect(subs.find((s) => s.plan === "creator")!.renews).toBe(false);
  });

  it("month passes stack and never renew", async () => {
    const u = await makeUser();
    for (let i = 0; i < 2; i++) {
      const ref = await makePayment(u.id, "month_pass", "pro");
      await applyEvents("paystack", [{ type: "checkout_paid", reference: ref, grantsFirstPeriod: true }]);
    }
    const subs = await subsOf(u.id);
    expect(subs).toHaveLength(1);
    expect(subs[0].kind).toBe("pass");
    expect(subs[0].renews).toBe(false);
    const days = (subs[0].currentPeriodEnd.getTime() - Date.now()) / 864e5;
    expect(days).toBeGreaterThan(59.9);
    expect(days).toBeLessThan(60.1);
    expect(await balance(u.id)).toBe(2 * 400 * 60);
  });

  it("a cancelled plan lasts to the end of its period; minutes stay after it ends", async () => {
    const u = await makeUser();
    const ref = await makePayment(u.id, "subscription", "creator");
    await applyEvents("paystack", [{ type: "checkout_paid", reference: ref, grantsFirstPeriod: true }]);
    const [sub] = await subsOf(u.id);
    await db.update(subscriptions).set({ renews: false }).where(eq(subscriptions.id, sub.id));
    expect((await activePlan(u.id)).plan).toBe("creator");

    // A failed renewal keeps the plan for a few days of grace while the provider retries.
    await db
      .update(subscriptions)
      .set({ status: "past_due", currentPeriodEnd: new Date(Date.now() - 864e5) })
      .where(eq(subscriptions.id, sub.id));
    expect((await activePlan(u.id)).plan).toBe("creator");

    await db.update(subscriptions).set({ currentPeriodEnd: new Date(Date.now() - 5 * 864e5) }).where(eq(subscriptions.id, sub.id));
    expect((await activePlan(u.id)).plan).toBe("free");
    expect(await balance(u.id)).toBe(120 * 60);
  });

  it("an unknown payment is an error, so the provider retries it", async () => {
    await expect(applyEvents("paystack", [{ type: "checkout_paid", reference: "nope", grantsFirstPeriod: true }])).rejects.toThrow();
  });

  it("tops free users up to 15 minutes once a month, without touching paid minutes", async () => {
    const free = await makeUser();
    await db.insert(creditLedger).values({ userId: free.id, delta: 180, reason: "adjustment", refId: `a_${free.id}` });
    await ensureFreeTopUp(free.id);
    await ensureFreeTopUp(free.id);
    expect(await balance(free.id)).toBe(15 * 60);

    const rich = await makeUser();
    const ref = await makePayment(rich.id, "pack", "m300");
    await applyEvents("paystack", [{ type: "checkout_paid", reference: ref, grantsFirstPeriod: true }]);
    await ensureFreeTopUp(rich.id);
    expect(await balance(rich.id)).toBe(300 * 60);

    // The signup allowance counts as the first month's minutes.
    const fresh = await makeUser();
    await db.insert(creditLedger).values({ userId: fresh.id, delta: 900, reason: "signup_bonus", refId: fresh.id });
    await db.insert(creditLedger).values({ userId: fresh.id, delta: -800, reason: "export", refId: `e_${fresh.id}` });
    await ensureFreeTopUp(fresh.id);
    expect(await balance(fresh.id)).toBe(100);
  });
});
