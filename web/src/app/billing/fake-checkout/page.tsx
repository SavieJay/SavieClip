import { and, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { payments } from "@/db/schema";
import { FakeCheckout } from "@/components/fake-checkout";
import { requireUser } from "@/lib/auth";
import { formatMoney } from "@/lib/currency";
import { env } from "@/lib/env";
import { pack, paidPlan } from "@/lib/pricing";

export const metadata: Metadata = { title: "Test checkout" };

/** Stands in for the Paystack or Stripe payment page when BILLING_FAKE=true. */
export default async function FakeCheckoutPage({ searchParams }: PageProps<"/billing/fake-checkout">) {
  // Read the request first so this page is rendered per request, never baked in at build time.
  const ref = (await searchParams).ref;
  if (!env.BILLING_FAKE) notFound();
  const user = await requireUser();
  if (typeof ref !== "string") notFound();
  const payment = await db.query.payments.findFirst({
    where: and(eq(payments.provider, "fake"), eq(payments.reference, ref), eq(payments.userId, user.id)),
  });
  if (!payment) notFound();
  const what =
    payment.kind === "pack"
      ? `${pack(payment.item)?.minutes} export minutes`
      : `${paidPlan(payment.item)?.name} plan${payment.kind === "month_pass" ? ", one month" : ", monthly"}`;
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-5 py-16">
      <div className="card p-6">
        <p className="chip bg-warn/10 text-warn">Test payment: no real money</p>
        <h1 className="mt-4 font-display text-xl font-bold">{what}</h1>
        <p className="mt-1 font-display text-4xl font-extrabold tracking-tight">{formatMoney(payment.amount / 100, payment.currency)}</p>
        <FakeCheckout reference={payment.reference} />
      </div>
    </main>
  );
}
