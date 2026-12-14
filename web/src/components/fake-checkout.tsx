"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function FakeCheckout({ reference }: { reference: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function finish(action: "pay" | "fail") {
    setBusy(true);
    await fetch("/api/billing/fake", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, reference }),
    });
    router.push(`/billing/return?provider=fake&ref=${reference}`);
  }
  return (
    <div className="mt-6 flex gap-3">
      <button className="btn-primary flex-1" disabled={busy} onClick={() => finish("pay")}>Pay</button>
      <button className="btn-ghost" disabled={busy} onClick={() => finish("fail")}>Decline</button>
    </div>
  );
}
