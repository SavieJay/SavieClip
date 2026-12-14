import "server-only";
import type { BillingProvider } from "@/db/schema";
import { env } from "@/lib/env";
import { fakeProvider } from "./fake";
import { paystackProvider } from "./paystack";
import { stripeProvider } from "./stripe";
import type { Provider } from "./types";

/** Naira goes through Paystack, dollars through Stripe. Null when that provider isn't set up. */
export function providerFor(currency: "NGN" | "USD"): Provider | null {
  if (env.BILLING_FAKE) return fakeProvider(currency);
  if (currency === "NGN") return env.PAYSTACK_SECRET_KEY ? paystackProvider : null;
  return env.STRIPE_SECRET_KEY ? stripeProvider : null;
}

export function providerById(id: BillingProvider, currency: "NGN" | "USD" = "NGN"): Provider | null {
  if (id === "fake") return env.BILLING_FAKE ? fakeProvider(currency) : null;
  if (id === "paystack") return env.PAYSTACK_SECRET_KEY ? paystackProvider : null;
  return env.STRIPE_SECRET_KEY ? stripeProvider : null;
}

export type { Provider };
