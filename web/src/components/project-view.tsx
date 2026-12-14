"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { ClipView, ProjectView as View } from "@/lib/project-view";
import { ASPECTS, CAPTION_STYLES } from "@/lib/options";
import { StatusBadge } from "./status-badge";

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
  return data;
}

function isBusy(v: View) {
  if (["uploading", "queued", "transcribing", "picking"].includes(v.project.status)) return true;
  if (v.project.statusDetail?.startsWith("Searching") || v.project.statusDetail === "Finding more moments") return true;
  return v.clips.some(
    (c) => c.previewStatus === "pending" || c.previewStatus === "rendering" || c.exports.some((e) => e.status === "queued" || e.status === "rendering"),
  );
}

export function ProjectView({ initial }: { initial: View }) {
  const router = useRouter();
  const [view, setView] = useState(initial);
  const [toast, setToast] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/projects/${initial.project.id}`);
    if (res.ok) setView(await res.json());
  }, [initial.project.id]);

  useEffect(() => {
    if (!isBusy(view)) return;
    const t = setTimeout(refresh, 2500);
    return () => clearTimeout(t);
  }, [view, refresh]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Something went wrong.");
    }
    await refresh();
  };

  const { project } = view;
  const processing = ["uploading", "queued", "transcribing", "picking"].includes(project.status);

  return (
    <div>
      <Link href="/dashboard" className="text-sm text-ink-soft hover:text-ink">← All projects</Link>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-3xl font-extrabold tracking-tight">{project.title}</h1>
        <StatusBadge status={project.status} />
      </div>
      {project.durationSec && (
        <p className="mt-1 text-sm text-ink-soft">
          {fmt(project.durationSec)} long · {view.clips.length} clips
        </p>
      )}

      {view.demoTranscript && (
        <p className="mt-5 rounded-xl bg-amber-50 px-4 py-3 text-sm text-warn ring-1 ring-amber-200">
          <strong>Demo transcript.</strong> No speech-to-text service is connected yet, so the captions and picks below
          use sample words, not what is actually said in this video.
        </p>
      )}

      {processing && <Processing detail={project.statusDetail} status={project.status} />}

      {project.status === "failed" && (
        <div className="card mt-8 p-6">
          <p className="font-medium">We couldn&apos;t process this video.</p>
          <p className="mt-1 text-sm text-ink-soft">{project.error ?? "Please try uploading it again."}</p>
          <p className="mt-3 text-sm text-ink-soft">Nothing was charged.</p>
        </div>
      )}

      {project.status === "ready" && (
        <>
          <TopicSearch projectId={project.id} detail={project.statusDetail} onSearch={(focus) => act(() => call(`/api/projects/${project.id}/search`, "POST", { focus }))} />
          <div className="mt-6 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {view.clips.map((clip) => (
              <ClipCard
                key={clip.id}
                clip={clip}
                plan={view.plan}
                onTrim={(start, end) => act(() => call(`/api/clips/${clip.id}`, "PATCH", { start, end }))}
                onDelete={() => act(() => call(`/api/clips/${clip.id}`, "PATCH", { deleted: true }))}
                onExport={(aspect, captionStyle) =>
                  act(async () => {
                    await call(`/api/clips/${clip.id}/export`, "POST", { aspect, captionStyle });
                    router.refresh(); // update the minutes left in the header
                    setToast("Export started. It will be ready to download in a minute or two.");
                  })
                }
              />
            ))}
          </div>
        </>
      )}

      {toast && (
        <div role="status" className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-5 py-3 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

function Processing({ detail, status }: { detail: string | null; status: string }) {
  const steps = [
    ["queued", "Uploaded"],
    ["transcribing", "Transcribing"],
    ["picking", "Finding moments"],
  ] as const;
  const current = steps.findIndex(([s]) => s === status);
  return (
    <div className="card mt-8 p-6">
      <ol className="flex flex-wrap gap-6 text-sm">
        {steps.map(([s, label], i) => (
          <li key={s} className={`flex items-center gap-2 ${i <= current ? "text-ink" : "text-ink-soft/60"}`}>
            <span className={`size-2.5 rounded-full ${i < current ? "bg-ok" : i === current ? "animate-pulse bg-brand" : "bg-line"}`} />
            {label}
          </li>
        ))}
      </ol>
      <p className="mt-4 text-sm text-ink-soft">{detail ?? "Working on it…"}</p>
      <p className="mt-1 text-xs text-ink-soft">
        You can leave this page. A one-hour video usually takes a few minutes.
      </p>
    </div>
  );
}

function TopicSearch({ detail, onSearch }: { projectId: string; detail: string | null; onSearch: (focus: string) => void }) {
  const [focus, setFocus] = useState("");
  const searching = detail?.startsWith("Searching") || detail === "Finding more moments";
  return (
    <div className="mt-8">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSearch(focus.trim());
        }}
        className="flex flex-col gap-3 sm:flex-row"
      >
        <input
          className="field flex-1"
          placeholder='Find a clip about… e.g. "forgiveness", "the story about my father", "pricing"'
          value={focus}
          onChange={(e) => setFocus(e.target.value)}
          maxLength={200}
          disabled={searching}
        />
        <button className="btn-ghost" disabled={searching}>
          {searching ? "Searching…" : focus.trim() ? "Find clips" : "Find more clips"}
        </button>
      </form>
      {detail && !searching && detail.match(/^(Found|No)/) && <p className="mt-2 text-xs text-ink-soft">{detail}</p>}
    </div>
  );
}

function ClipCard({
  clip,
  plan,
  onTrim,
  onDelete,
  onExport,
}: {
  clip: ClipView;
  plan: string;
  onTrim: (start: number, end: number) => Promise<void>;
  onDelete: () => Promise<void>;
  onExport: (aspect: string, captionStyle: string) => Promise<void>;
}) {
  const [showText, setShowText] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [aspect, setAspect] = useState("9:16");
  const [style, setStyle] = useState("bold");
  const [busy, setBusy] = useState(false);
  const length = clip.endSec - clip.startSec;
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    await fn();
    setBusy(false);
  };

  return (
    <article className="card flex flex-col overflow-hidden" data-testid="clip-card">
      <div className="relative aspect-[9/16] max-h-[460px] bg-ink">
        {clip.previewUrl && clip.previewStatus === "ready" ? (
          <video src={clip.previewUrl} controls playsInline preload="metadata" className="h-full w-full object-contain" />
        ) : (
          <div className="grid h-full place-items-center px-6 text-center text-sm text-white/60">
            {clip.previewStatus === "failed" ? "Preview couldn't be made." : "Making a preview…"}
          </div>
        )}
        <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white">{fmt(length)}</span>
        {clip.focus && (
          <span className="absolute right-3 top-3 max-w-[60%] truncate rounded-full bg-glow px-2 py-0.5 text-xs font-medium text-ink">
            {clip.focus}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-5">
        <h3 className="font-semibold leading-snug">{clip.title}</h3>
        <p className="mt-1 text-xs text-ink-soft">
          {fmt(clip.startSec)}–{fmt(clip.endSec)} in the full video
        </p>

        <dl className="mt-4 space-y-2 text-sm">
          <div>
            <dt className="inline font-medium">Hook: </dt>
            <dd className="inline text-ink-soft">{clip.hook}</dd>
          </div>
          <div>
            <dt className="inline font-medium">Payoff: </dt>
            <dd className="inline text-ink-soft">{clip.payoff}</dd>
          </div>
          <div>
            <dt className="inline font-medium">Why: </dt>
            <dd className="inline text-ink-soft">{clip.reason}</dd>
          </div>
        </dl>

        {clip.contextWarning && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-warn ring-1 ring-amber-200">
            <strong>Check the context.</strong> {clip.contextWarning}
          </p>
        )}

        <button className="mt-3 self-start text-xs font-medium text-ink-soft underline hover:text-ink" onClick={() => setShowText(!showText)}>
          {showText ? "Hide what's said" : "Read what's said"}
        </button>
        {showText && (
          <div className="mt-2 max-h-48 overflow-y-auto rounded-lg bg-paper p-3 text-xs leading-relaxed">
            {clip.before && <p className="text-ink-soft/60">…{clip.before}</p>}
            <p className="my-1">{clip.text}</p>
            {clip.after && <p className="text-ink-soft/60">{clip.after}…</p>}
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
          <TrimButton label="+ Sentence before" title={clip.before} disabled={busy || !clip.before} onClick={() => run(() => onTrim(-1, 0))} />
          <TrimButton label="+ Sentence after" title={clip.after} disabled={busy || !clip.after} onClick={() => run(() => onTrim(0, 1))} />
          <TrimButton label="− First sentence" disabled={busy || clip.startSentence === clip.endSentence} onClick={() => run(() => onTrim(1, 0))} />
          <TrimButton label="− Last sentence" disabled={busy || clip.startSentence === clip.endSentence} onClick={() => run(() => onTrim(0, -1))} />
        </div>

        <div className="mt-auto pt-5">
          {exporting ? (
            <div className="space-y-3 rounded-xl bg-paper p-3">
              <Choice label="Shape" value={aspect} onChange={setAspect} options={ASPECTS} />
              <Choice label="Captions" value={style} onChange={setStyle} options={CAPTION_STYLES} />
              <p className="text-xs text-ink-soft">
                Uses {Math.ceil(length / 60)} export minute{Math.ceil(length / 60) === 1 ? "" : "s"}. Refunded automatically if the export fails.
                {plan === "free" && " Free exports have a small SavieClip mark in the corner."}
              </p>
              <div className="flex gap-2">
                <button
                  className="btn-primary flex-1"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await onExport(aspect, style);
                      setExporting(false);
                    })
                  }
                >
                  Export 1080p
                </button>
                <button className="btn-ghost" onClick={() => setExporting(false)}>Cancel</button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <button className="btn-primary flex-1" onClick={() => setExporting(true)} disabled={clip.previewStatus !== "ready"}>
                Export
              </button>
              <button className="btn-ghost" onClick={() => confirm("Remove this clip?") && run(onDelete)} aria-label="Remove clip">
                Remove
              </button>
            </div>
          )}

          {clip.exports.length > 0 && (
            <ul className="mt-3 space-y-1.5 text-xs">
              {clip.exports.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-2 rounded-lg bg-paper px-3 py-2">
                  <span className="text-ink-soft">
                    {e.aspect} · {CAPTION_STYLES.find((s) => s.id === e.captionStyle)?.label ?? e.captionStyle}
                  </span>
                  {e.status === "done" ? (
                    <a href={`/api/exports/${e.id}/download`} className="font-semibold text-brand hover:underline">Download</a>
                  ) : e.status === "failed" ? (
                    <span className="text-red-700" title={e.error ?? undefined}>Failed · refunded</span>
                  ) : (
                    <span className="text-ink-soft">Rendering…</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </article>
  );
}

function TrimButton({ label, title, disabled, onClick }: { label: string; title?: string | null; disabled: boolean; onClick: () => void }) {
  return (
    <button
      className="rounded-lg border border-line bg-white px-2 py-1.5 font-medium hover:border-ink/30 disabled:opacity-40"
      title={title ?? undefined}
      disabled={disabled}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

function Choice({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: readonly { id: string; label: string; hint: string }[];
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-xs font-medium">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            title={o.hint}
            onClick={() => onChange(o.id)}
            className={`rounded-full px-3 py-1 text-xs ring-1 transition ${
              value === o.id ? "bg-ink text-white ring-ink" : "bg-white text-ink ring-line hover:ring-ink/30"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
