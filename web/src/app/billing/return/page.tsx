import type { Metadata } from "next";
import Link from "next/link";
import { AppHeader } from "@/components/app-header";
import { AutoRefresh } from "@/components/auto-refresh";
import { requireUser } from "@/lib/auth";
import { activePlan, confirmCheckout } from "@/lib/billing";
import { creditBalance } from "@/lib/credits";
import { pack, paidPlan } from "@/lib/pricing";

export const metadata: Metadata = { title: "Payment" };

/**
 * Where the payment page sends people back. We ask the provider directly, so the plan shows
 * up straight away even if its webhook is slow; the webhook then finds nothing left to do.
 */
export default async function BillingReturn({ searchParams }: PageProps<"/billing/return">) {
  const user = await requireUser();
  const q = await searchParams;
  const provider = q.provider;
  const ref = typeof q.ref === "string" ? q.ref : "";
  // Paystack also adds its own ?reference=; ours is the same value.
  const reference = ref || (typeof q.reference === "string" ? q.reference : "");

  let payment: Awaited<ReturnType<typeof confirmCheckout>> | null = null;
  let problem: string | null = null;
  if ((provider === "paystack" || provider === "stripe" || provider === "fake") && reference) {
    try {
      payment = await confirmCheckout(user.id, provider, reference);
    } catch (err) {
      problem = err instanceof Error ? err.message : "We couldn't check this payment.";
    }
  } else {
    problem = "This link is missing the payment details.";
  }
  const [balance, active] = await Promise.all([creditBalance(user.id), activePlan(user.id)]);

  let title = "Checking your payment…";
  let body = "This usually takes a few seconds. This page updates by itself.";
  if (problem) {
    title = "We couldn't confirm this payment";
    body = `${problem} If money left your account, it will show up on your Billing page within a few minutes; if it doesn't, contact us and we'll sort it out.`;
  } else if (payment?.status === "paid") {
    title = "Payment received. Thank you!";
    body =
      payment.kind === "pack"
        ? `${pack(payment.item)?.minutes} export minutes were added. They never expire.`
        : `You're on ${paidPlan(active.plan)?.name ?? "your new plan"}. Your export minutes are ready to use.`;
  } else if (payment?.status === "failed") {
    title = "The payment didn't go through";
    body = "Nothing was charged. You can try again with another card or payment method.";
  }

  return (
    <>
      <AppHeader minutesLeft={Math.floor(balance / 60)} />
      <main className="mx-auto w-full max-w-xl flex-1 px-5 py-16 text-center">
        {payment?.status === "pending" && !problem && <AutoRefresh seconds={4} />}
        <h1 className="font-display text-3xl font-extrabold tracking-tight" data-testid="payment-result">{title}</h1>
        <p className="mt-3 text-ink-soft">{body}</p>
        <p className="mt-2 text-sm text-ink-soft">You have {Math.floor(balance / 60)} export minutes.</p>
        <div className="mt-8 flex justify-center gap-3">
          <Link href="/dashboard" className="btn-primary">Back to my clips</Link>
          <Link href="/billing" className="btn-ghost">Billing</Link>
        </div>
      </main>
    </>
  );
}
