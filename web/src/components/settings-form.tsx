"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { LANGUAGES } from "@/lib/options";
import { TRANSLATIONS } from "./scripture-panel";

type Values = {
  currency: "NGN" | "USD";
  defaultLanguage: string;
  vocabulary: string;
  scriptureCards: boolean;
  scriptureTranslation: string;
  requireApproval: boolean;
  approverName: string;
};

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
    <form onSubmit={save} className="stagger mt-8 space-y-6">
      <section className="card p-6 transition-shadow duration-300 focus-within:shadow-lift">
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

      <section className="card grid gap-5 p-6 transition-shadow duration-300 focus-within:shadow-lift sm:grid-cols-2">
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

      <section className="card p-6 transition-shadow duration-300 focus-within:shadow-lift">
        <h2 className="font-display text-xl font-bold">Scripture cards</h2>
        <p className="mt-1 text-sm text-ink-soft">
          When a clip mentions a verse, like “John 3:16” or “Romans chapter 8 verse 28”, show the words on screen. You can
          change the wording or hide a card in each clip.
        </p>
        <label className="mt-4 flex min-h-10 items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            checked={values.scriptureCards}
            onChange={(e) => setValues({ ...values, scriptureCards: e.target.checked })}
          />
          Show scripture cards in new previews and exports
        </label>
        <label className="label mt-3" htmlFor="translation">Translation</label>
        <select
          id="translation"
          className="field sm:max-w-xs"
          value={values.scriptureTranslation}
          onChange={(e) => setValues({ ...values, scriptureTranslation: e.target.value })}
        >
          {TRANSLATIONS.map((t) => (
            <option key={t.id} value={t.id}>{t.label}</option>
          ))}
        </select>
      </section>

      <section className="card p-6 transition-shadow duration-300 focus-within:shadow-lift">
        <h2 className="font-display text-xl font-bold">Approval before posting</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Send each clip to your pastor, producer or client as a link. They watch it on their phone and approve it or ask
          for changes, no account needed. Posting stays locked until the clip is approved, and any edit needs a fresh look.
        </p>
        <label className="mt-4 flex min-h-10 items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            checked={values.requireApproval}
            onChange={(e) => setValues({ ...values, requireApproval: e.target.checked })}
          />
          Clips need approval before they can be posted
        </label>
        <label className="label mt-3" htmlFor="approver">Who approves <span className="font-normal text-ink-soft">(optional)</span></label>
        <input
          id="approver"
          className="field sm:max-w-xs"
          placeholder="e.g. Pastor Femi"
          value={values.approverName}
          maxLength={80}
          onChange={(e) => setValues({ ...values, approverName: e.target.value })}
        />
      </section>

      <section className="card p-6 transition-shadow duration-300 focus-within:shadow-lift">
        <h2 className="font-display text-xl font-bold">Plan</h2>
        <p className="mt-1 text-sm text-ink-soft">
          You&apos;re on the <strong className="capitalize text-ink">{plan}</strong> plan with {minutesLeft} export minutes left.{" "}
          <Link href="/billing" className="font-medium text-accent hover:underline">Manage billing</Link>
        </p>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={busy}>{busy ? "Saving…" : "Save settings"}</button>
        {status && <p className="text-sm text-ink-soft" role="status">{status}</p>}
      </div>
    </form>
  );
}
