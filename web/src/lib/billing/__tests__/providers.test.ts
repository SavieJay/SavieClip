import { createHmac, randomUUID } from "node:crypto";
import Stripe from "stripe";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool } from "@/db";
import { payments, providerPlans, users } from "@/db/schema";
import { translate as paystackTranslate, verifySignature } from "../providers/paystack";
import { translate as stripeTranslate } from "../providers/stripe";

const dbUp = await pool.query("select 1 from provider_plans limit 1").then(
  () => true,
  () => false,
);
afterAll(() => pool.end());

describe("Stripe webhooks", () => {
  const stripe = new Stripe("sk_test_dummy");

  it("rejects a forged signature and accepts a real one", () => {
    const secret = "whsec_test";
    const payload = JSON.stringify({ id: "evt_1", object: "event", type: "ping", data: { object: {} } });
    const header = stripe.webhooks.generateTestHeaderString({ payload, secret });
    expect(stripe.webhooks.constructEvent(payload, header, secret).id).toBe("evt_1");
    expect(() => stripe.webhooks.constructEvent(payload, header, "whsec_other")).toThrow();
  });

  const event = (type: string, object: object) => ({ id: "evt", type, data: { object } }) as unknown as Stripe.Event;

  it("a completed subscription checkout links the subscription but leaves the grant to the invoice", () => {
    const [e] = stripeTranslate(
      event("checkout.session.completed", {
        id: "cs_1",
        mode: "subscription",
        payment_status: "paid",
        subscription: "sub_1",
        customer: "cus_1",
        metadata: { userId: "u_1", kind: "subscription", item: "pro" },
      }),
    );
    expect(e).toMatchObject({ type: "checkout_paid", reference: "cs_1", grantsFirstPeriod: false, subscription: { id: "sub_1" } });
  });

  it("a bank-debit checkout waits until the money arrives", () => {
    const meta = { metadata: { kind: "pack" } };
    expect(stripeTranslate(event("checkout.session.completed", { id: "cs_2", mode: "payment", payment_status: "unpaid", ...meta }))).toEqual([]);
  });

  it("ignores checkouts that aren't SavieClip's", () => {
    expect(stripeTranslate(event("checkout.session.completed", { id: "cs_3", mode: "payment", payment_status: "paid", metadata: {} }))).toEqual([]);
  });

  it("a paid invoice grants a period and carries what's needed to create the subscription", () => {
    const [e] = stripeTranslate(
      event("invoice.paid", {
        id: "in_1",
        customer: "cus_1",
        amount_paid: 2400,
        parent: { subscription_details: { subscription: "sub_1", metadata: { userId: "u_1", plan: "pro" } } },
        lines: { data: [{ period: { start: 1_700_000_000, end: 1_702_592_000 } }] },
      }),
    );
    expect(e).toMatchObject({
      type: "period_paid",
      paymentRef: "in_1",
      match: { subscriptionId: "sub_1" },
      create: { userId: "u_1", plan: "pro", currency: "USD", amount: 2400 },
    });
    expect(e.type === "period_paid" && e.periodEnd?.getTime()).toBe(1_702_592_000 * 1000);
  });

  it("cancelling at period end turns renewal off without ending the plan", () => {
    const [e] = stripeTranslate(
      event("customer.subscription.updated", {
        id: "sub_1",
        status: "active",
        cancel_at_period_end: true,
        cancel_at: null,
        items: { data: [{ current_period_end: 1_702_592_000 }] },
      }),
    );
    expect(e).toMatchObject({ type: "subscription_changed", renews: false, status: "active" });
  });
});

describe("Paystack webhooks", () => {
  it("checks the HMAC-SHA512 signature of the raw body", () => {
    const body = JSON.stringify({ event: "charge.success", data: {} });
    const good = createHmac("sha512", "sk_test_x").update(body).digest("hex");
    expect(verifySignature(body, good, "sk_test_x")).toBe(true);
    expect(verifySignature(body + " ", good, "sk_test_x")).toBe(false);
    expect(verifySignature(body, good, "sk_test_y")).toBe(false);
    expect(verifySignature(body, null, "sk_test_x")).toBe(false);
    expect(verifySignature(body, "zz", "sk_test_x")).toBe(false);
  });

  it("a not-renewing or disabled subscription stops renewing but is never cut short", async () => {
    for (const ev of ["subscription.not_renew", "subscription.disable"]) {
      const [e] = await paystackTranslate({ event: ev, data: { subscription_code: "SUB_x", status: "complete" } });
      expect(e).toEqual({ type: "subscription_changed", match: { subscriptionId: "SUB_x" }, renews: false });
    }
  });

  it.skipIf(!dbUp)("tells our checkouts apart from Paystack's renewal charges", async () => {
    const code = `PLN_${randomUUID().slice(0, 6)}`;
    await db.insert(providerPlans).values({ provider: "paystack", key: `pro:NGN:${randomUUID()}`, providerPlanId: code });
    const userId = `u_${randomUUID().slice(0, 8)}`;
    await db.insert(users).values({ id: userId, name: "T", email: `${userId}@example.com` });
    const reference = `sc_${randomUUID().slice(0, 8)}`;
    await db.insert(payments).values({ userId, provider: "paystack", kind: "pack", item: "m60", currency: "NGN", amount: 590000, reference });

    const ours = await paystackTranslate({ event: "charge.success", data: { reference, status: "success", customer: { email: "a@b.c" } } });
    expect(ours).toEqual([{ type: "checkout_paid", reference, grantsFirstPeriod: true, subscription: undefined }]);

    const renewal = await paystackTranslate({
      event: "charge.success",
      data: { reference: "T_renew", status: "success", customer: { email: "a@b.c" }, plan: { plan_code: code } },
    });
    expect(renewal).toEqual([{ type: "period_paid", paymentRef: "T_renew", match: { email: "a@b.c", plan: "pro" } }]);

    const stranger = await paystackTranslate({ event: "charge.success", data: { reference: "T_other", status: "success" } });
    expect(stranger).toEqual([]);

    const invoice = await paystackTranslate({
      event: "invoice.update",
      data: { paid: true, transaction: { reference: "T_renew" }, subscription: { subscription_code: "SUB_1" } },
    });
    expect(invoice[0]).toMatchObject({ type: "period_paid", paymentRef: "T_renew", match: { subscriptionId: "SUB_1" } });
  });
});
