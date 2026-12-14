"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function AccountActions({ id, name, upcoming }: { id: string; name: string; upcoming: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"check" | "remove" | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function check() {
    setBusy("check");
    const res = await fetch(`/api/social/accounts/${id}/check`, { method: "POST" });
    setNote(res.ok ? "Checking… this takes a few seconds." : "Couldn't start a check.");
    // The worker usually finishes within a couple of seconds.
    setTimeout(() => {
      router.refresh();
      setBusy(null);
      setNote(null);
    }, 3000);
  }

  async function remove() {
    const warning = upcoming
      ? `Disconnect ${name}? Its ${upcoming} scheduled post${upcoming === 1 ? "" : "s"} will be removed too.`
      : `Disconnect ${name}?`;
    if (!confirm(warning)) return;
    setBusy("remove");
    await fetch(`/api/social/accounts/${id}`, { method: "DELETE" });
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="btn-ghost btn-sm" disabled={!!busy} onClick={check}>
        {busy === "check" ? "Checking…" : "Check now"}
      </button>
      <button type="button" className="btn btn-sm text-ink-soft hover:text-bad" disabled={!!busy} onClick={remove}>
        Disconnect
      </button>
      {note && <span role="status" className="text-sm text-ink-soft">{note}</span>}
    </div>
  );
}
