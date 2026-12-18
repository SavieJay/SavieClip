"use client";

import Link from "next/link";
import { AlertTriangle, CalendarClock, Smartphone, X } from "lucide-react";
import { useEffect, useState } from "react";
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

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
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-night/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-labelledby="schedule-title">
      <div className="rise max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-lift sm:rounded-3xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="schedule-title" className="font-display text-2xl font-extrabold">Post this clip</h2>
            <p className="mt-0.5 truncate text-sm text-ink-soft">{clipTitle}</p>
          </div>
          <button type="button" className="-mr-2 -mt-1 inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-sm font-medium text-ink-soft hover:bg-paper hover:text-ink" onClick={onClose}>
            <X className="size-4" aria-hidden /> Close
          </button>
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
                  No accounts connected yet. <Link href="/accounts" className="font-semibold text-accent hover:underline">Connect one</Link>, or send the
                  video to your phone below.
                </p>
              ) : (
                <ul className="mt-1 space-y-2">
                  {accounts.map((a) => {
                    const already = taken.get(a.id);
                    const broken = a.status === "needs_reconnect";
                    return (
                      <li key={a.id}>
                        <label className={`flex min-h-12 items-center gap-3 rounded-2xl px-3.5 py-2.5 ring-1 transition-colors duration-200 ${selected.includes(a.id) ? "bg-brand-soft ring-brand/40" : "ring-line"} ${broken || already ? "bg-paper text-ink-soft" : "cursor-pointer hover:bg-paper"}`}>
                          <input
                            type="checkbox"
                            className="size-5 accent-brand"
                            disabled={broken || !!already}
                            checked={selected.includes(a.id)}
                            onChange={(e) => setSelected((s) => (e.target.checked ? [...s, a.id] : s.filter((x) => x !== a.id)))}
                          />
                          <span className="flex-1 text-sm">
                            <span className="font-medium">{a.name}</span> <span className="text-ink-soft">· {PLATFORMS[a.platform].label}</span>
                          </span>
                          {broken && <Link href="/accounts" className="text-sm font-semibold text-bad underline">Reconnect</Link>}
                          {!broken && a.status === "expiring" && <span className="text-sm text-warn">Reconnect soon</span>}
                          {already && <span className="chip bg-surface text-ink-soft">{already.status === "published" ? "Posted" : "Scheduled"}</span>}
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
                <p className="mt-1.5 flex flex-wrap gap-x-3 text-sm text-ink-soft">
                  {platforms.map((p) => (
                    <span key={p} className={caption.length > PLATFORMS[p].captionLimit ? "font-semibold text-bad" : ""}>
                      {PLATFORMS[p].label} {caption.length}/{PLATFORMS[p].captionLimit}
                    </span>
                  ))}
                </p>
              )}
            </div>

            <fieldset>
              <legend className="label">When</legend>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                <label className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-4 font-medium ring-1 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand ${when === "now" ? "bg-ink text-paper ring-ink" : "ring-line hover:bg-paper"}`}>
                  <input type="radio" name="when" className="sr-only" checked={when === "now"} onChange={() => setWhen("now")} /> Now
                </label>
                <label className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-4 font-medium ring-1 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand ${when === "later" ? "bg-ink text-paper ring-ink" : "ring-line hover:bg-paper"}`}>
                  <input type="radio" name="when" className="sr-only" checked={when === "later"} onChange={() => setWhen("later")} />
                  <CalendarClock className="size-4" aria-hidden /> Later
                </label>
                {when === "later" && (
                  <input type="datetime-local" className="field sm:w-auto" value={at} min={localInput(new Date())} onChange={(e) => setAt(e.target.value)} aria-label="Date and time" />
                )}
              </div>
              {when === "later" && <p className="mt-1.5 text-sm text-ink-soft">Your time zone: {zone}</p>}
            </fieldset>

            {(problems.length > 0 || error) && (
              <p role="alert" className="flex gap-2 rounded-2xl bg-bad/10 px-3.5 py-2.5 text-sm text-bad ring-1 ring-bad/20">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                {error ?? problems.join(" ")}
              </p>
            )}

            <div className="flex flex-col-reverse gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
              <button type="button" className="inline-flex min-h-11 items-center justify-center gap-1.5 text-sm font-semibold text-accent hover:underline" onClick={() => setPhone(true)}>
                <Smartphone className="size-4" aria-hidden />
                Send to my phone instead
              </button>
              <button
                type="button"
                className="btn-primary w-full sm:w-auto"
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
