"use client";

import { Check, Circle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { PaymentKind } from "@/db/schema";
import { formatMoney, type Currency } from "@/lib/currency";
import { PACKS, PLANS } from "@/lib/pricing";
import { CheckoutButton } from "./checkout-button";

export function PricingTable({
  initialCurrency,
  currentPlan,
  signedIn,
  available,
}: {
  initialCurrency: Currency;
  currentPlan?: string;
  signedIn: boolean;
  /** Which checkouts each currency offers right now. Empty means that currency isn't open yet. */
  available: Record<Currency, PaymentKind[]>;
}) {
  const [currency, setCurrency] = useState<Currency>(initialCurrency);
  const kinds = available[currency];

  return (
    <>
      <div className="mt-8 inline-flex rounded-full bg-surface p-1 ring-1 ring-line" role="radiogroup" aria-label="Currency">
        {(["NGN", "USD"] as const).map((c) => (
          <button
            key={c}
            role="radio"
            aria-checked={currency === c}
            onClick={() => setCurrency(c)}
            className={`min-h-10 rounded-full px-5 text-sm font-semibold transition-colors duration-200 ${currency === c ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"}`}
          >
            {c === "NGN" ? "₦ Naira" : "$ Dollars"}
          </button>
        ))}
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {PLANS.map((plan) => {
          const current = currentPlan === plan.id;
          return (
            <div key={plan.id} className={`card group relative flex flex-col p-6 ${plan.highlight ? "popular ring-2 ring-brand lg:-mt-2 lg:mb-2" : ""}`} data-testid={`plan-${plan.id}`}>
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-bold">{plan.name}</h2>
                {plan.highlight && <span className="chip sheen-bg bg-brand text-white">Most popular</span>}
              </div>
              <p className="mt-1 text-sm text-ink-soft">{plan.tagline}</p>
              <p className="mt-5">
                <span key={currency} className="rise inline-block font-display text-4xl font-extrabold tracking-tight">{formatMoney(plan.price[currency], currency)}</span>
                <span className="text-sm text-ink-soft"> / month</span>
              </p>
              <ul className="mt-5 flex-1 space-y-2 text-sm">
                {plan.features.map((f) => (
                  <li key={f.text} className={`flex gap-2 ${f.soon ? "text-ink-soft" : ""}`}>
                    {f.soon ? (
                      <Circle className="mt-0.5 size-4 shrink-0 text-ink-soft/50" aria-hidden />
                    ) : (
                      <Check className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden />
                    )}
                    <span>
                      {f.text}
                      {f.soon && <span className="ml-1.5 inline-block rounded-md bg-paper px-1.5 py-0.5 text-xs font-medium">Coming soon</span>}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-6 space-y-2">
                {current ? (
                  <Link href="/billing" className="btn w-full bg-paper text-ink-soft hover:text-ink">
                    Your plan · manage
                  </Link>
                ) : plan.id === "free" ? (
                  <Link href={signedIn ? "/dashboard" : "/signup"} className="btn-ghost w-full">
                    {signedIn ? "Go to projects" : "Start free"}
                  </Link>
                ) : !signedIn ? (
                  <Link href="/signup" className={`${plan.highlight ? "btn-primary" : "btn-ghost"} w-full`}>Start free, upgrade any time</Link>
                ) : kinds.length === 0 ? (
                  <button className={`${plan.highlight ? "btn-primary" : "btn-ghost"} w-full`} disabled title="Payments in this currency open soon">
                    Coming soon
                  </button>
                ) : (
                  <>
                    {kinds.includes("subscription") && (
                      <CheckoutButton kind="subscription" item={plan.id} currency={currency} className={`${plan.highlight ? "btn-primary" : "btn-ghost"} w-full`}>
                        {currency === "NGN" ? "Pay monthly by card" : "Choose " + plan.name}
                      </CheckoutButton>
                    )}
                    {kinds.includes("month_pass") && (
                      <CheckoutButton kind="month_pass" item={plan.id} currency={currency} className="btn-ghost w-full">
                        Pay for one month
                      </CheckoutButton>
                    )}
                  </>
                )}
                {!current && plan.id !== "free" && kinds.includes("month_pass") && signedIn && (
                  <p className="text-center text-sm text-ink-soft">One month: card, bank transfer or USSD. Doesn&apos;t renew.</p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <section className="mt-12">
        <h2 className="font-display text-2xl font-extrabold">Need more minutes?</h2>
        <p className="mt-1 text-sm text-ink-soft">Top up any time, on any plan. Minutes never expire.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PACKS.map((p) => (
            <div key={p.id} className="card flex items-center justify-between gap-5 p-5 transition duration-300 hover:-translate-y-0.5 hover:shadow-lift" data-testid={`pack-${p.id}`}>
              <div>
                <p className="font-display text-lg font-bold">{p.minutes} minutes</p>
                <p className="text-sm text-ink-soft">{formatMoney(p.price[currency], currency)}</p>
              </div>
              {signedIn && kinds.includes("pack") ? (
                <CheckoutButton kind="pack" item={p.id} currency={currency} className="btn-ghost btn-sm">Buy</CheckoutButton>
              ) : (
                <span className="text-sm text-ink-soft">{signedIn ? "Coming soon" : "Sign up to buy"}</span>
              )}
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
