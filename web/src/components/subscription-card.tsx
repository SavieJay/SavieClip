"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const longDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** One plan, with one-click cancel and resume. No retention maze. */
export function SubscriptionCard(props: {
  id: string;
  name: string;
  price: string;
  kind: "recurring" | "pass";
  renews: boolean;
  pastDue: boolean;
  periodEnd: string;
  fake: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(url: string, body: unknown, method = "PATCH") {
    setBusy(true);
    setError(null);
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) setError(data.error ?? "Something went wrong. Please try again.");
    router.refresh();
  }

  const end = longDate(props.periodEnd);
  return (
    <div className={`card p-5 sm:p-6 ${props.pastDue ? "ring-1 ring-warn/40" : ""}`} data-testid="subscription">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-display text-lg font-bold">
            {props.name} <span className="font-body text-base font-normal text-ink-soft">· {props.price}{props.kind === "pass" ? " for one month" : " a month"}</span>
          </p>
          <p className={`mt-1 text-sm ${props.pastDue ? "text-warn" : "text-ink-soft"}`} data-testid="renewal">
            {props.pastDue
              ? `Your last payment didn't go through. We'll retry for a few days; your plan stays on meanwhile.`
              : props.kind === "pass"
                ? `Paid up to ${end}. A pass doesn't renew: nothing more will be charged.`
                : props.renews
                  ? `Renews on ${end}.`
                  : `Cancelled. Your plan stays on until ${end}, and you keep every minute. Nothing more will be charged.`}
          </p>
        </div>
        {props.kind === "recurring" && (
          <div className="flex flex-wrap gap-2">
            {props.renews ? (
              <button className="btn-ghost btn-sm" disabled={busy} onClick={() => send(`/api/billing/subscriptions/${props.id}`, { renews: false })}>
                {busy ? "Cancelling…" : "Cancel plan"}
              </button>
            ) : (
              <button className="btn-primary btn-sm" disabled={busy} onClick={() => send(`/api/billing/subscriptions/${props.id}`, { renews: true })}>
                {busy ? "Resuming…" : "Resume"}
              </button>
            )}
            {props.fake && props.renews && (
              <button className="btn-ghost btn-sm" disabled={busy} title="Test payments only"
                onClick={() => send("/api/billing/fake", { action: "renew", subscriptionId: props.id }, "POST")}>
                Simulate renewal
              </button>
            )}
          </div>
        )}
      </div>
      {error && <p className="mt-2 text-sm text-bad" role="alert">{error}</p>}
    </div>
  );
}
