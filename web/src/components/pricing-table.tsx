"use client";

import Link from "next/link";
import { useState } from "react";
import { formatMoney, type Currency } from "@/lib/currency";
import { PLANS } from "@/lib/pricing";

export function PricingTable({
  initialCurrency,
  currentPlan,
  signedIn,
}: {
  initialCurrency: Currency;
  currentPlan?: string;
  signedIn: boolean;
}) {
  const [currency, setCurrency] = useState<Currency>(initialCurrency);

  return (
    <>
      <div className="mt-8 inline-flex rounded-full bg-white p-1 ring-1 ring-line" role="radiogroup" aria-label="Currency">
        {(["NGN", "USD"] as const).map((c) => (
          <button
            key={c}
            role="radio"
            aria-checked={currency === c}
            onClick={() => setCurrency(c)}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${currency === c ? "bg-ink text-white" : "text-ink-soft hover:text-ink"}`}
          >
            {c === "NGN" ? "₦ Naira" : "$ Dollars"}
          </button>
        ))}
      </div>

      <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
        {PLANS.map((plan) => {
          const current = currentPlan === plan.id;
          return (
            <div key={plan.id} className={`card flex flex-col p-6 ${plan.highlight ? "ring-2 ring-brand" : ""}`}>
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">{plan.name}</h2>
                {plan.highlight && <span className="rounded-full bg-brand/10 px-2 py-0.5 text-xs font-medium text-brand">Most popular</span>}
              </div>
              <p className="mt-1 text-sm text-ink-soft">{plan.tagline}</p>
              <p className="mt-5">
                <span className="font-display text-4xl font-extrabold tracking-tight">{formatMoney(plan.price[currency], currency)}</span>
                <span className="text-sm text-ink-soft"> / month</span>
              </p>
              <ul className="mt-5 flex-1 space-y-2 text-sm">
                {plan.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <span className="text-ok">✓</span>
                    {f}
                  </li>
                ))}
              </ul>
              <div className="mt-6">
                {current ? (
                  <p className="rounded-full bg-paper py-2.5 text-center text-sm font-medium text-ink-soft">Your plan</p>
                ) : plan.id === "free" ? (
                  <Link href={signedIn ? "/dashboard" : "/signup"} className="btn-ghost w-full">
                    {signedIn ? "Go to projects" : "Start free"}
                  </Link>
                ) : (
                  <button className="btn-primary w-full" disabled title="Paid plans open soon">
                    Coming soon
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
