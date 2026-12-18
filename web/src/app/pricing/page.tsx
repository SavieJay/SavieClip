import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { HandCoins, Lock, MousePointerClick } from "lucide-react";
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
        <header className="sticky top-0 z-30 border-b border-line/70 bg-paper/85 backdrop-blur">
          <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-5">
            <Logo />
            <nav className="flex items-center gap-2">
              <Link href="/login" className="btn btn-sm hidden text-ink-soft hover:text-ink sm:inline-flex">Sign in</Link>
              <Link href="/signup" className="btn-primary btn-sm">Start free</Link>
            </nav>
          </div>
        </header>
      )}
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-14">
        <div className="relative max-w-2xl">
          <div aria-hidden className="pointer-events-none absolute -left-10 -top-14 -z-10 h-48 w-[28rem] max-w-full opacity-30">
            <div className="aurora-a absolute left-0 top-0 size-48 rounded-full bg-flame/50 blur-[80px]" />
            <div className="aurora-b absolute left-40 top-6 size-40 rounded-full bg-glow/50 blur-[80px]" />
          </div>
          <p className="eyebrow blur-rise">Pricing</p>
          <h1 className="blur-rise mt-2 [animation-delay:80ms] font-display text-4xl font-extrabold tracking-tight md:text-5xl">Simple, honest pricing</h1>
          <p className="blur-rise mt-4 text-lg leading-relaxed text-ink-soft [animation-delay:160ms]">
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
        <div className="mt-14 grid gap-4 text-sm leading-relaxed text-ink-soft md:grid-cols-3">
          {[
            [MousePointerClick, "Cancel in one click", "On the Billing page. No emails, no waiting. Your plan runs to the end of the month you paid for."],
            [HandCoins, "Naira payments", "Through Paystack: monthly by card, or one month at a time by card, bank transfer or USSD. Dollar payments by card through Stripe."],
            [Lock, "Your clips stay yours", "Cancelling never locks your projects or downloads."],
          ].map(([Icon, title, body]) => {
            const I = Icon as typeof Lock;
            return (
              <div key={title as string} className="card p-5">
                <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-accent" aria-hidden><I className="size-5" /></span>
                <p className="mt-3 font-display text-base font-bold text-ink">{title as string}</p>
                <p className="mt-1">{body as string}</p>
              </div>
            );
          })}
        </div>
      </main>
    </>
  );
}
