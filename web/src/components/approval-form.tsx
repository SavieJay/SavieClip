"use client";

import { CheckCircle2, MessageSquareWarning } from "lucide-react";
import { useState } from "react";

type Decided = { approved: boolean; by: string | null; note: string | null };

export function ApprovalForm({ token, reviewerName, decided }: { token: string; reviewerName: string; decided: Decided | null }) {
  const [name, setName] = useState(decided?.by ?? reviewerName);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Decided | null>(decided);
  const [changing, setChanging] = useState(false);

  async function send(approve: boolean) {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/approvals/${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approve, name, note }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "Couldn't send. Please try again.");
    setDone({ approved: approve, by: name, note });
    setChanging(false);
  }

  if (done && !changing) {
    return (
      <div role="status" className={`mt-6 rounded-3xl p-5 ${done.approved ? "bg-ok/10 text-ok" : "bg-warn/10 text-warn"}`}>
        <p className="flex items-center gap-2 font-semibold">
          {done.approved ? <CheckCircle2 className="size-5" aria-hidden /> : <MessageSquareWarning className="size-5" aria-hidden />}
          {done.approved ? "Approved" : "Changes requested"}
          {done.by ? ` by ${done.by}` : ""}
        </p>
        {done.note && <p className="mt-1 text-sm text-ink">“{done.note}”</p>}
        <p className="mt-2 text-sm text-ink-soft">
          {done.approved ? "It can now be posted." : "They'll see your note and send a new link once it's fixed."}
        </p>
        <button type="button" className="btn-ghost btn-sm mt-3" onClick={() => setChanging(true)}>
          Change my answer
        </button>
      </div>
    );
  }

  return (
    <form className="mt-6 space-y-4 rounded-3xl bg-surface p-5 shadow-card ring-1 ring-line" onSubmit={(e) => e.preventDefault()}>
      <div>
        <label className="label" htmlFor="name">Your name</label>
        <input id="name" className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" />
      </div>
      <div>
        <label className="label" htmlFor="note">Note <span className="font-normal text-ink-soft">(needed if you ask for changes)</span></label>
        <textarea
          id="note"
          className="field min-h-24"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={1000}
          placeholder="e.g. Start one sentence earlier so the point is clear."
        />
      </div>
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="button" className="btn-primary flex-1" disabled={busy} onClick={() => send(true)}>
          <CheckCircle2 className="size-4" aria-hidden /> Approve
        </button>
        <button type="button" className="btn-ghost flex-1" disabled={busy} onClick={() => send(false)}>
          Ask for changes
        </button>
      </div>
    </form>
  );
}
