import "server-only";
import { randomUUID } from "node:crypto";
import type { Provider } from "./types";

/**
 * A stand-in for Paystack and Stripe in development and tests (BILLING_FAKE=true).
 * Checkout goes to a local page with "Pay" and "Decline" buttons, which feed the same
 * billing rules the real webhooks do.
 */
export function fakeProvider(currency: "NGN" | "USD"): Provider {
  return {
    id: "fake",
    currency,
    // Mirrors the real providers: one-month passes exist for naira only.
    kinds: currency === "NGN" ? ["subscription", "month_pass", "pack"] : ["subscription", "pack"],
    async checkout({ baseUrl }) {
      const reference = `fake_${randomUUID().replace(/-/g, "")}`;
      return { url: `${baseUrl}/billing/fake-checkout?ref=${reference}`, reference };
    },
    async parseWebhook() {
      return null;
    },
    async confirm() {
      return []; // the fake checkout page applies its result directly
    },
    async setRenewal() {},
  };
}
