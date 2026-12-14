import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { db } from "@/db";
import { profiles } from "@/db/schema";
import { AppHeader } from "@/components/app-header";
import { Logo } from "@/components/logo";
import { PricingTable } from "@/components/pricing-table";
import { getUser } from "@/lib/auth";
import { activePlan, checkoutKinds } from "@/lib/billing";
import { creditBalance } from "@/lib/credits";
import { currencyFromHeaders, type Currency } from "@/lib/currency";

export const metadata: Metadata = { title: "Pricing" };

export default async function Pricing() {
  const user = await getUser();
  let currency: Currency = currencyFromHeaders(await headers());
  let minutes: number | undefined;
  let plan: string | undefined;
  if (user) {
    const profile = await db.query.profiles.findFirst({ where: eq(profiles.userId, user.id) });
    if (profile) currency = profile.currency as Currency;
    plan = (await activePlan(user.id)).plan;
    minutes = Math.floor((await creditBalance(user.id)) / 60);
  }

  return (
    <>
      {user ? (
        <AppHeader minutesLeft={minutes} />
      ) : (
        <header className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-5">
          <Logo />
          <Link href="/signup" className="btn-primary">Start free</Link>
        </header>
      )}
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-14">
        <div className="max-w-2xl">
          <h1 className="font-display text-4xl font-extrabold tracking-tight">Simple, honest pricing</h1>
          <p className="mt-3 text-ink-soft">
            Finding and previewing clips is always free. You only use export minutes when you download a finished clip,
            and a failed export is refunded automatically. Unused minutes never disappear when you cancel.
          </p>
        </div>
        <PricingTable
          initialCurrency={currency}
          currentPlan={plan}
          signedIn={!!user}
          available={{ NGN: checkoutKinds("NGN"), USD: checkoutKinds("USD") }}
        />
        <div className="mt-12 grid gap-6 text-sm text-ink-soft md:grid-cols-3">
          <p><strong className="text-ink">Cancel in one click</strong> on the Billing page. No emails, no waiting. Your plan runs to the end of the month you paid for.</p>
          <p><strong className="text-ink">Naira payments</strong> through Paystack: monthly by card, or one month at a time by card, bank transfer or USSD. Dollar payments by card through Stripe.</p>
          <p><strong className="text-ink">Your clips stay yours.</strong> Cancelling never locks your projects or downloads.</p>
        </div>
      </main>
    </>
  );
}
