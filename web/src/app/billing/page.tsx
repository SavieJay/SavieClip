import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { ArrowUpRight, Clock, CreditCard, Receipt } from "lucide-react";
import Link from "next/link";
import { db } from "@/db";
import { creditLedger, payments, profiles } from "@/db/schema";
import { AppHeader } from "@/components/app-header";
import { CountUp } from "@/components/count-up";
import { PageHeader } from "@/components/page-header";
import { SubscriptionCard } from "@/components/subscription-card";
import { requireUser } from "@/lib/auth";
import { activePlan, liveSubscriptions } from "@/lib/billing";
import { creditBalance } from "@/lib/credits";
import { formatMoney, type Currency } from "@/lib/currency";
import { env } from "@/lib/env";
import { pack, paidPlan } from "@/lib/pricing";

export const metadata: Metadata = { title: "Billing" };

const REASONS: Record<string, string> = {
  signup_bonus: "Welcome minutes",
  free_monthly: "Monthly free top-up",
  plan_grant: "Plan minutes",
  pack: "Minutes pack",
  export: "Export",
  refund: "Refund for a failed export",
  adjustment: "Adjustment",
};

const date = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const mins = (seconds: number) => {
  const m = Math.abs(seconds) / 60;
  return `${seconds < 0 ? "−" : "+"}${m >= 10 || Number.isInteger(m) ? Math.round(m) : m.toFixed(1)} min`;
};

export default async function Billing({ searchParams }: PageProps<"/billing">) {
  const user = await requireUser();
  const [balance, active, subs, ledger, paid, profile] = await Promise.all([
    creditBalance(user.id),
    activePlan(user.id),
    liveSubscriptions(user.id),
    db.select().from(creditLedger).where(eq(creditLedger.userId, user.id)).orderBy(desc(creditLedger.createdAt)).limit(30),
    db.select().from(payments).where(eq(payments.userId, user.id)).orderBy(desc(payments.createdAt)).limit(20),
    db.query.profiles.findFirst({ where: eq(profiles.userId, user.id) }),
  ]);
  const cancelledCheckout = (await searchParams).checkout === "cancelled";
  const currency = (profile?.currency ?? "USD") as Currency;
  const planName = active.plan === "free" ? "Free" : paidPlan(active.plan)!.name;

  return (
    <>
      <AppHeader minutesLeft={Math.floor(balance / 60)} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10">
        <PageHeader title="Billing" intro="Your plan, your minutes, and every payment. Cancel or change in one click." />
        {cancelledCheckout && (
          <p className="mt-4 rounded-2xl bg-surface px-4 py-3 text-sm text-ink-soft ring-1 ring-line">Checkout cancelled. Nothing was charged.</p>
        )}
        {env.BILLING_FAKE && (
          <p className="mt-4 rounded-2xl bg-warn/10 px-4 py-3 text-sm text-warn ring-1 ring-warn/20">
            <strong>Test payments.</strong> Payments are simulated on this server; no real money moves.
          </p>
        )}

        <section className="stagger mt-8 grid gap-4 sm:grid-cols-2">
          <div className="card flex flex-col p-6 transition duration-300 hover:-translate-y-0.5 hover:shadow-lift">
            <p className="flex items-center gap-2 text-sm font-medium text-ink-soft"><CreditCard className="size-4" aria-hidden /> Plan</p>
            <p className="mt-2 font-display text-3xl font-extrabold" data-testid="current-plan">{planName}</p>
            <p className="mt-1 flex-1 text-sm text-ink-soft">
              {active.plan === "free" ? "Topped up to 15 export minutes at the start of every month." : "Thanks for supporting SavieClip."}
            </p>
            <Link href="/pricing" className="btn-primary mt-5 self-start">
              {active.plan === "free" ? "Upgrade" : "Change plan or top up"} <ArrowUpRight className="size-4" aria-hidden />
            </Link>
          </div>
          <div className="card relative flex flex-col overflow-hidden bg-night p-6 text-white shadow-lift transition duration-300 hover:-translate-y-0.5 hover:shadow-[0_14px_34px_rgb(242_84_45/0.25)]">
            <div aria-hidden className="pointer-events-none absolute inset-0">
              <div className="aurora-a absolute -right-10 -top-14 size-44 rounded-full bg-flame/40 blur-3xl" />
              <div className="aurora-b absolute -bottom-16 right-16 size-32 rounded-full bg-glow/25 blur-3xl" />
            </div>
            <p className="relative flex items-center gap-2 text-sm font-medium text-white/70"><Clock className="size-4" aria-hidden /> Export minutes left</p>
            <p className="relative mt-2 font-display text-5xl font-extrabold tracking-tight">
              <span aria-hidden><CountUp value={Math.floor(balance / 60)} /></span>
              <span className="sr-only" data-testid="minutes-left">{Math.floor(balance / 60)}</span>
            </p>
            <p className="relative mt-auto pt-4 text-sm text-white/70">Paid minutes never expire, even if you cancel.</p>
          </div>
        </section>

        {subs.length > 0 && (
          <section className="stagger mt-8 space-y-4">
            <h2 className="font-display text-xl font-extrabold">Your plans</h2>
            {subs.map((s) => (
              <SubscriptionCard
                key={s.id}
                id={s.id}
                name={paidPlan(s.plan)!.name}
                price={formatMoney(s.amount / 100, s.currency)}
                kind={s.kind}
                renews={s.renews}
                pastDue={s.status === "past_due"}
                periodEnd={s.currentPeriodEnd.toISOString()}
                fake={s.provider === "fake"}
              />
            ))}
          </section>
        )}

        <section className="mt-10">
          <h2 className="font-display text-xl font-extrabold">Minutes history</h2>
          <ul className="card mt-3 divide-y divide-line overflow-hidden text-sm" data-testid="ledger">
            {ledger.length === 0 && <li className="px-5 py-4 text-ink-soft">Nothing yet.</li>}
            {ledger.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors duration-200 hover:bg-paper/70">
                <span className="font-medium">
                  {REASONS[row.reason] ?? row.reason}
                  <span className="block text-sm text-ink-soft sm:ml-2 sm:inline">{date(row.createdAt)}</span>
                </span>
                <span className={`shrink-0 font-display font-bold tabular-nums ${row.delta < 0 ? "text-ink-soft" : "text-ok"}`}>{row.delta === 0 ? "—" : mins(row.delta)}</span>
              </li>
            ))}
          </ul>
        </section>

        {paid.length > 0 && (
          <section className="mt-10">
            <h2 className="flex items-center gap-2 font-display text-xl font-extrabold"><Receipt className="size-5" aria-hidden /> Payments</h2>
            <ul className="card mt-3 divide-y divide-line overflow-hidden text-sm">
              {paid.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3.5 transition-colors duration-200 hover:bg-paper/70">
                  <span className="font-medium">
                    {p.kind === "pack"
                      ? `${pack(p.item)?.minutes ?? "?"} minutes`
                      : `${paidPlan(p.item)?.name ?? p.item}${p.kind === "month_pass" ? ", one month" : ", monthly"}`}
                    <span className="block text-sm text-ink-soft sm:ml-2 sm:inline">{date(p.createdAt)}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="font-display font-bold tabular-nums">{formatMoney(p.amount / 100, p.currency)}</span>
                    <span className={`chip bg-paper ${p.status === "paid" ? "text-ok" : p.status === "failed" ? "text-bad" : "text-ink-soft"}`}>
                      {p.status === "paid" ? "Paid" : p.status === "failed" ? "Failed" : "Not completed"}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="mt-8 text-sm text-ink-soft">Prices shown in {currency === "NGN" ? "naira" : "dollars"} by default; change it in Settings.</p>
      </main>
    </>
  );
}
