"use client";

import Link from "next/link";
import { useState } from "react";
import type { Platform } from "@/db/schema";
import { captionProblems, PLATFORMS } from "@/lib/social/platforms";
import { PhonePanel } from "./phone-panel";

export type AccountOption = { id: string; platform: Platform; name: string; status: "ok" | "expiring" | "needs_reconnect" };
type ExistingPost = { accountId: string; status: string; scheduledAt: string };

/** "2026-12-14T16:00" for a datetime-local input, in the browser's own time zone. */
function localInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function nextSlot() {
  const d = new Date(Date.now() + 60 * 60_000);
  d.setMinutes(0, 0, 0);
  return d;
}

export function ScheduleDialog({
  exportId,
  clipTitle,
  accounts,
  existing,
  onClose,
  onDone,
}: {
  exportId: string;
  clipTitle: string;
  accounts: AccountOption[];
  existing: ExistingPost[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const taken = new Map(existing.filter((p) => p.status !== "failed").map((p) => [p.accountId, p]));
  const [selected, setSelected] = useState<string[]>([]);
  const [caption, setCaption] = useState(clipTitle);
  const [title, setTitle] = useState(clipTitle.slice(0, 100));
  const [when, setWhen] = useState<"now" | "later">("later");
  const [at, setAt] = useState(localInput(nextSlot()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phone, setPhone] = useState(false);

  const chosen = accounts.filter((a) => selected.includes(a.id));
  const platforms = [...new Set(chosen.map((a) => a.platform))];
  const problems = captionProblems(caption, platforms);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const scheduledAt = when === "now" ? new Date() : new Date(at);
      const res = await fetch("/api/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ exportId, accountIds: selected, caption, title: platforms.includes("youtube") ? title : null, scheduledAt: scheduledAt.toISOString() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Couldn't schedule that.");
      const n = selected.length;
      onDone(
        when === "now"
          ? `Posting to ${n} account${n === 1 ? "" : "s"} now. We'll let you know when it's live.`
          : `Scheduled for ${scheduledAt.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} on ${n} account${n === 1 ? "" : "s"}.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't schedule that.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-labelledby="schedule-title">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3">
          <h2 id="schedule-title" className="font-display text-xl font-extrabold">Post this clip</h2>
          <button type="button" className="text-sm text-ink-soft hover:text-ink" onClick={onClose}>Close</button>
        </div>

        {phone ? (
          <div className="mt-4 space-y-4">
            <PhonePanel exportId={exportId} />
            <button type="button" className="btn-ghost btn-sm" onClick={() => setPhone(false)}>Back to scheduling</button>
          </div>
        ) : (
          <div className="mt-4 space-y-5">
            <fieldset>
              <legend className="label">Where</legend>
              {accounts.length === 0 ? (
                <p className="mt-1 text-sm text-ink-soft">
                  No accounts connected yet. <Link href="/accounts" className="font-semibold text-brand hover:underline">Connect one</Link>, or send the
                  video to your phone below.
                </p>
              ) : (
                <ul className="mt-1 space-y-1.5">
                  {accounts.map((a) => {
                    const already = taken.get(a.id);
                    const broken = a.status === "needs_reconnect";
                    return (
                      <li key={a.id}>
                        <label className={`flex items-center gap-3 rounded-lg px-3 py-2 ring-1 ring-line ${broken || already ? "opacity-60" : "cursor-pointer hover:bg-paper"}`}>
                          <input
                            type="checkbox"
                            disabled={broken || !!already}
                            checked={selected.includes(a.id)}
                            onChange={(e) => setSelected((s) => (e.target.checked ? [...s, a.id] : s.filter((x) => x !== a.id)))}
                          />
                          <span className="flex-1 text-sm">
                            <span className="font-medium">{a.name}</span> <span className="text-ink-soft">· {PLATFORMS[a.platform].label}</span>
                          </span>
                          {broken && <Link href="/accounts" className="text-xs font-semibold text-red-700 hover:underline">Reconnect</Link>}
                          {!broken && a.status === "expiring" && <span className="text-xs text-warn">Reconnect soon</span>}
                          {already && <span className="text-xs text-ink-soft">{already.status === "published" ? "Posted" : "Scheduled"}</span>}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </fieldset>

            {platforms.includes("youtube") && (
              <div>
                <label className="label" htmlFor="yt-title">YouTube title</label>
                <input id="yt-title" className="field" maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
            )}

            <div>
              <label className="label" htmlFor="caption">Caption</label>
              <textarea id="caption" className="field min-h-28" value={caption} onChange={(e) => setCaption(e.target.value)} />
              {platforms.length > 0 && (
                <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-ink-soft">
                  {platforms.map((p) => (
                    <span key={p} className={caption.length > PLATFORMS[p].captionLimit ? "font-semibold text-red-700" : ""}>
                      {PLATFORMS[p].label} {caption.length}/{PLATFORMS[p].captionLimit}
                    </span>
                  ))}
                </p>
              )}
            </div>

            <fieldset>
              <legend className="label">When</legend>
              <div className="mt-1 flex flex-wrap items-center gap-4 text-sm">
                <label className="flex items-center gap-2">
                  <input type="radio" name="when" checked={when === "now"} onChange={() => setWhen("now")} /> Now
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" name="when" checked={when === "later"} onChange={() => setWhen("later")} /> Later
                </label>
                {when === "later" && (
                  <input type="datetime-local" className="field w-auto" value={at} min={localInput(new Date())} onChange={(e) => setAt(e.target.value)} aria-label="Date and time" />
                )}
              </div>
              {when === "later" && <p className="mt-1 text-xs text-ink-soft">Your time zone: {zone}</p>}
            </fieldset>

            {(problems.length > 0 || error) && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">{error ?? problems.join(" ")}</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button type="button" className="text-sm font-semibold text-brand hover:underline" onClick={() => setPhone(true)}>
                Send to my phone instead
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={busy || selected.length === 0 || problems.length > 0 || !caption.trim() || (when === "later" && !at)}
                onClick={submit}
              >
                {busy ? "Saving…" : when === "now" ? "Post now" : "Schedule"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
