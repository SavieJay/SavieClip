"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Platform } from "@/db/schema";
import { captionProblems, PLATFORMS } from "@/lib/social/platforms";
import { PhonePanel } from "./phone-panel";

export type CalendarPost = {
  id: string;
  exportId: string;
  status: "scheduled" | "publishing" | "published" | "failed" | "canceled";
  caption: string;
  title: string | null;
  scheduledAt: string;
  publishedAt: string | null;
  error: string | null;
  errorKind: "reconnect" | "rejected" | "temporary" | null;
  externalUrl: string | null;
  attempts: number;
  clipTitle: string;
  projectId: string;
  aspect: string;
  account: { name: string; platform: Platform; status: string };
};

const noop = () => () => {};
const dayKey = (d: Date) => d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const dateTime = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function localInput(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function CalendarView({ posts, focus }: { posts: CalendarPost[]; focus: string | null }) {
  // Rendered after mount, so days and times use the viewer's own time zone.
  const ready = useSyncExternalStore(noop, () => true, () => false);
  useEffect(() => {
    if (ready && focus) document.getElementById(`post-${focus}`)?.scrollIntoView({ block: "center" });
  }, [ready, focus]);
  if (!ready) return <p className="mt-8 text-sm text-ink-soft">Loading…</p>;

  const failed = posts.filter((p) => p.status === "failed");
  const upcoming = posts.filter((p) => p.status === "scheduled" || p.status === "publishing");
  const done = posts.filter((p) => p.status === "published").reverse();
  const days = new Map<string, CalendarPost[]>();
  for (const p of upcoming) {
    const k = dayKey(new Date(p.scheduledAt));
    days.set(k, [...(days.get(k) ?? []), p]);
  }

  return (
    <div className="mt-8 space-y-10">
      {failed.length > 0 && (
        <section>
          <h2 className="font-display text-lg font-extrabold text-red-700">Needs attention</h2>
          <div className="mt-3 space-y-3">{failed.map((p) => <PostCard key={p.id} post={p} focus={p.id === focus} />)}</div>
        </section>
      )}
      <section>
        <h2 className="font-display text-lg font-extrabold">Coming up</h2>
        {upcoming.length === 0 && <p className="mt-2 text-sm text-ink-soft">Nothing scheduled.</p>}
        {[...days].map(([day, list]) => (
          <div key={day} className="mt-4">
            <h3 className="text-sm font-semibold text-ink-soft">{day}</h3>
            <div className="mt-2 space-y-3">{list.map((p) => <PostCard key={p.id} post={p} focus={p.id === focus} />)}</div>
          </div>
        ))}
      </section>
      {done.length > 0 && (
        <section>
          <h2 className="font-display text-lg font-extrabold">Posted (last 30 days)</h2>
          <div className="mt-3 space-y-3">{done.map((p) => <PostCard key={p.id} post={p} focus={p.id === focus} />)}</div>
        </section>
      )}
    </div>
  );
}

const ADVICE: Record<string, string> = {
  reconnect: "Reconnect the account, then retry.",
  rejected: "Change what the platform objected to, then retry.",
  temporary: "The platform had trouble. Retrying usually works.",
};

function PostCard({ post, focus }: { post: CalendarPost; focus: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<"view" | "edit" | "phone">("view");
  const [at, setAt] = useState(localInput(post.scheduledAt));
  const [caption, setCaption] = useState(post.caption);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editable = post.status === "scheduled" || post.status === "failed";
  const problems = captionProblems(caption, [post.account.platform]);

  async function send(method: "PATCH" | "DELETE", body?: unknown) {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/posts/${post.id}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "Something went wrong.");
    setMode("view");
    router.refresh();
  }

  const label = PLATFORMS[post.account.platform].label;
  return (
    <article id={`post-${post.id}`} data-export={post.exportId} className={`card p-4 ${focus ? "ring-2 ring-brand" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm">
            <span className="font-semibold">{post.status === "published" && post.publishedAt ? dateTime(post.publishedAt) : time(post.scheduledAt)}</span>
            <span className="text-ink-soft"> · {post.account.name} · {label}</span>
          </p>
          <Link href={`/projects/${post.projectId}`} className="text-sm text-ink-soft hover:text-ink">{post.clipTitle} ({post.aspect})</Link>
        </div>
        <StatusPill post={post} />
      </div>

      {mode === "edit" ? (
        <div className="mt-3 space-y-3">
          <input type="datetime-local" className="field w-auto" value={at} onChange={(e) => setAt(e.target.value)} aria-label="New time" />
          <textarea className="field min-h-24" value={caption} onChange={(e) => setCaption(e.target.value)} aria-label="Caption" />
          <p className={`text-xs ${problems.length ? "text-red-700" : "text-ink-soft"}`}>
            {problems[0] ?? `${caption.length}/${PLATFORMS[post.account.platform].captionLimit}`}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-primary btn-sm"
              disabled={busy || problems.length > 0}
              // A failed post with its old time unchanged goes out now.
              onClick={() => send("PATCH", { caption, ...(at !== localInput(post.scheduledAt) ? { scheduledAt: new Date(at).toISOString() } : {}) })}
            >
              Save
            </button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setMode("view")}>Cancel</button>
          </div>
        </div>
      ) : (
        <p className="mt-2 line-clamp-3 whitespace-pre-line text-sm">{post.caption}</p>
      )}

      {post.status === "failed" && post.error && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">
          {post.error} {post.errorKind && ADVICE[post.errorKind]}
        </p>
      )}
      {post.status === "published" && post.error && <p className="mt-2 text-sm text-ink-soft">{post.error}</p>}
      {post.status === "scheduled" && post.errorKind === "temporary" && post.error && (
        <p className="mt-2 text-xs text-warn">Trying again shortly: {post.error}</p>
      )}
      {post.status === "scheduled" && post.account.status !== "ok" && (
        <p className="mt-2 text-xs text-warn">
          {post.account.name} {post.account.status === "expiring" ? "needs reconnecting soon" : "needs reconnecting"}.{" "}
          <Link href="/accounts" className="font-semibold underline">Accounts</Link>
        </p>
      )}
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}

      {mode === "phone" && (
        <div className="mt-3 border-t border-line pt-3">
          <PhonePanel exportId={post.exportId} postId={post.id} />
        </div>
      )}

      {mode !== "edit" && (
        <div className="mt-3 flex flex-wrap gap-2">
          {post.status === "failed" && post.account.status !== "needs_reconnect" && (
            <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={() => send("PATCH", {})}>Retry now</button>
          )}
          {post.status === "failed" && post.account.status === "needs_reconnect" && (
            <Link href="/accounts" className="btn-primary btn-sm">Reconnect</Link>
          )}
          {editable && <button type="button" className="btn-ghost btn-sm" onClick={() => setMode("edit")}>Edit</button>}
          {post.externalUrl && (
            <a href={post.externalUrl} target="_blank" rel="noreferrer" className="btn-ghost btn-sm">View on {label}</a>
          )}
          <button type="button" className="btn-ghost btn-sm" onClick={() => setMode(mode === "phone" ? "view" : "phone")}>
            {mode === "phone" ? "Hide" : "Send to phone"}
          </button>
          {editable && (
            <button type="button" className="btn-sm text-ink-soft hover:text-red-700" disabled={busy} onClick={() => confirm("Cancel this post?") && send("DELETE")}>
              Cancel post
            </button>
          )}
        </div>
      )}
    </article>
  );
}

function StatusPill({ post }: { post: CalendarPost }) {
  const styles: Record<string, [string, string]> = {
    scheduled: ["Scheduled", "bg-paper text-ink-soft ring-line"],
    publishing: ["Posting…", "bg-amber-50 text-warn ring-amber-200"],
    published: ["Posted", "bg-emerald-50 text-ok ring-emerald-200"],
    failed: ["Didn't post", "bg-red-50 text-red-700 ring-red-200"],
  };
  const [text, cls] = styles[post.status] ?? [post.status, ""];
  return <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${cls}`}>{text}</span>;
}
