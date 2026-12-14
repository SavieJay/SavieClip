import type { BillingProvider, PaymentKind, subscriptions } from "@/db/schema";
import type { BillingEvent } from "../core";

export type CheckoutInput = {
  user: { id: string; email: string; name: string };
  kind: PaymentKind;
  /** Plan id or pack id. */
  item: string;
  /** Product name shown on the provider's checkout page. */
  label: string;
  /** In the currency's smallest unit. */
  amount: number;
  /** Absolute URL of the app, for return links. */
  baseUrl: string;
};

export type ParsedWebhook = { eventId: string; type: string; events: BillingEvent[] };

export interface Provider {
  id: BillingProvider;
  currency: "NGN" | "USD";
  kinds: PaymentKind[];
  /** Starts a checkout. Returns where to send the user and the reference to store on the payment. */
  checkout(input: CheckoutInput): Promise<{ url: string; reference: string }>;
  /** Verifies a webhook's signature and translates it. Null means the signature is wrong. */
  parseWebhook(rawBody: string, headers: Headers): Promise<ParsedWebhook | null>;
  /** Asks the provider about a checkout when the user comes back, in case the webhook is slow. */
  confirm(reference: string): Promise<BillingEvent[]>;
  /** Turns automatic renewal off (cancel) or back on (resume). */
  setRenewal(sub: typeof subscriptions.$inferSelect, renews: boolean, email: string): Promise<void>;
}
