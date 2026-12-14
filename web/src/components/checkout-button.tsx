"use client";

import { useState } from "react";

/** Starts a checkout and sends the browser to the payment page. */
export function CheckoutButton({
  kind,
  item,
  currency,
  className,
  children,
}: {
  kind: "subscription" | "month_pass" | "pack";
  item: string;
  currency: "NGN" | "USD";
  className?: string;
  children: React.ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/billing/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, item, currency }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.url) {
      window.location.assign(data.url);
      return;
    }
    setBusy(false);
    setError(res.status === 401 ? "Please sign in first." : data.error ?? "Couldn't start the payment. Please try again.");
  }
  return (
    <>
      <button type="button" className={className} onClick={go} disabled={busy}>
        {busy ? "Opening checkout…" : children}
      </button>
      {error && <p className="mt-2 text-xs text-red-700" role="alert">{error}</p>}
    </>
  );
}
