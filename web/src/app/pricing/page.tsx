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
    if (profile) {
      currency = profile.currency as Currency;
      plan = profile.plan;
    }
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
        <PricingTable initialCurrency={currency} currentPlan={plan} signedIn={!!user} />
        <div className="mt-12 grid gap-6 text-sm text-ink-soft md:grid-cols-3">
          <p><strong className="text-ink">Cancel in one click</strong> from Settings. No emails, no waiting.</p>
          <p><strong className="text-ink">Naira payments</strong> by card, bank transfer or USSD through Paystack. Dollar payments by card.</p>
          <p><strong className="text-ink">Your clips stay yours.</strong> Projects stay downloadable for 90 days after you cancel.</p>
        </div>
      </main>
    </>
  );
}
