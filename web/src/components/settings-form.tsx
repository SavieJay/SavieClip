"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { LANGUAGES } from "@/lib/options";

type Values = { currency: "NGN" | "USD"; defaultLanguage: string; vocabulary: string };

export function SettingsForm({ initial, plan, minutesLeft }: { initial: Values; plan: string; minutesLeft: number }) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatus(null);
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    setStatus(res.ok ? "Saved." : data.error ?? "Couldn't save. Please try again.");
    if (res.ok) router.refresh();
  }

  return (
    <form onSubmit={save} className="mt-8 space-y-6">
      <section className="card p-6">
        <h2 className="font-display text-xl font-bold"><label htmlFor="vocab">Words to get right</label></h2>
        <p className="mt-1 text-sm text-ink-soft">
          Names and terms the captions should always spell correctly: your pastor or host, your church or show, places,
          slang. One per line. Used on every new upload.
        </p>
        <textarea
          id="vocab"
          className="field mt-4 min-h-40 font-mono"
          placeholder={"Pastor Adeyemi Olatunji\nRCCG Throne of Grace\nAbeg\nWahala"}
          value={values.vocabulary}
          onChange={(e) => setValues({ ...values, vocabulary: e.target.value })}
          maxLength={5000}
        />
      </section>

      <section className="card grid gap-5 p-6 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="lang">Usual spoken language</label>
          <select
            id="lang"
            className="field"
            value={values.defaultLanguage}
            onChange={(e) => setValues({ ...values, defaultLanguage: e.target.value })}
          >
            {LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>{l.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="currency">Currency</label>
          <select
            id="currency"
            className="field"
            value={values.currency}
            onChange={(e) => setValues({ ...values, currency: e.target.value as Values["currency"] })}
          >
            <option value="NGN">Naira (₦)</option>
            <option value="USD">US dollars ($)</option>
          </select>
        </div>
      </section>

      <section className="card p-6">
        <h2 className="font-display text-xl font-bold">Plan</h2>
        <p className="mt-1 text-sm text-ink-soft">
          You&apos;re on the <strong className="capitalize text-ink">{plan}</strong> plan with {minutesLeft} export minutes left.{" "}
          <Link href="/billing" className="font-medium text-brand hover:underline">Manage billing</Link>
        </p>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={busy}>{busy ? "Saving…" : "Save settings"}</button>
        {status && <p className="text-sm text-ink-soft" role="status">{status}</p>}
      </div>
    </form>
  );
}
