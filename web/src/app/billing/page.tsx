import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { creditLedger, payments, profiles } from "@/db/schema";
import { AppHeader } from "@/components/app-header";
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
        <h1 className="font-display text-3xl font-extrabold tracking-tight">Billing</h1>
        {cancelledCheckout && (
          <p className="mt-4 rounded-xl bg-paper px-4 py-3 text-sm text-ink-soft ring-1 ring-line">Checkout cancelled. Nothing was charged.</p>
        )}
        {env.BILLING_FAKE && (
          <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-warn ring-1 ring-amber-200">
            <strong>Test payments.</strong> Payments are simulated on this server; no real money moves.
          </p>
        )}

        <section className="card mt-8 grid gap-6 p-6 sm:grid-cols-2">
          <div>
            <p className="text-sm text-ink-soft">Plan</p>
            <p className="mt-1 font-display text-2xl font-extrabold" data-testid="current-plan">{planName}</p>
            {active.plan === "free" && (
              <p className="mt-1 text-sm text-ink-soft">Topped up to 15 export minutes at the start of every month.</p>
            )}
          </div>
          <div>
            <p className="text-sm text-ink-soft">Export minutes left</p>
            <p className="mt-1 font-display text-2xl font-extrabold" data-testid="minutes-left">{Math.floor(balance / 60)}</p>
            <p className="mt-1 text-sm text-ink-soft">Paid minutes never expire, even if you cancel.</p>
          </div>
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <Link href="/pricing" className="btn-primary">{active.plan === "free" ? "Upgrade" : "Change plan or top up"}</Link>
          </div>
        </section>

        {subs.length > 0 && (
          <section className="mt-8 space-y-4">
            <h2 className="font-semibold">Your plans</h2>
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
          <h2 className="font-semibold">Minutes history</h2>
          <ul className="card mt-3 divide-y divide-line text-sm" data-testid="ledger">
            {ledger.length === 0 && <li className="p-4 text-ink-soft">Nothing yet.</li>}
            {ledger.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-4 px-4 py-2.5">
                <span>
                  {REASONS[row.reason] ?? row.reason}
                  <span className="ml-2 text-xs text-ink-soft">{date(row.createdAt)}</span>
                </span>
                <span className={row.delta < 0 ? "text-ink-soft" : "font-medium text-ok"}>{row.delta === 0 ? "—" : mins(row.delta)}</span>
              </li>
            ))}
          </ul>
        </section>

        {paid.length > 0 && (
          <section className="mt-10">
            <h2 className="font-semibold">Payments</h2>
            <ul className="card mt-3 divide-y divide-line text-sm">
              {paid.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-4 px-4 py-2.5">
                  <span>
                    {p.kind === "pack"
                      ? `${pack(p.item)?.minutes ?? "?"} minutes`
                      : `${paidPlan(p.item)?.name ?? p.item}${p.kind === "month_pass" ? ", one month" : ", monthly"}`}
                    <span className="ml-2 text-xs text-ink-soft">{date(p.createdAt)}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    <span>{formatMoney(p.amount / 100, p.currency)}</span>
                    <span className={`text-xs ${p.status === "paid" ? "text-ok" : p.status === "failed" ? "text-red-700" : "text-ink-soft"}`}>
                      {p.status === "paid" ? "Paid" : p.status === "failed" ? "Failed" : "Not completed"}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="mt-8 text-xs text-ink-soft">Prices shown in {currency === "NGN" ? "naira" : "dollars"} by default; change it in Settings.</p>
      </main>
    </>
  );
}
