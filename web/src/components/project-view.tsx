"use client";

import { AlertTriangle, CheckCircle2, ChevronLeft, Download, FileText, PencilLine, Send, Sparkles, Trash2 } from "lucide-react";
import { ApprovalPanel } from "./approval-panel";
import { ChapterList } from "./chapter-list";
import { ScripturePanel } from "./scripture-panel";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { ClipView, ProjectView as View } from "@/lib/project-view";
import { ASPECTS, CAPTION_STYLES } from "@/lib/options";
import { ScheduleDialog } from "./schedule-dialog";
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

const isSearching = (detail: string | null) => Boolean(detail?.startsWith("Searching") || detail?.startsWith("Finding more moments"));

function isBusy(v: View) {
  if (["uploading", "queued", "importing", "transcribing", "picking"].includes(v.project.status)) return true;
  if (isSearching(v.project.statusDetail)) return true;
  return v.clips.some(
    (c) => c.previewStatus === "pending" || c.previewStatus === "rendering" || c.exports.some((e) => e.status === "queued" || e.status === "rendering"),
  );
}

export function ProjectView({ initial }: { initial: View }) {
  const router = useRouter();
  const [view, setView] = useState(initial);
  const [toast, setToast] = useState<string | null>(null);
  const [posting, setPosting] = useState<{ exportId: string; clipTitle: string } | null>(null);
  const [chapter, setChapter] = useState<number | null>(null);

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
  const shown = chapter === null ? view.clips : view.clips.filter((c) => c.chapterIdx === chapter);
  const processing = ["uploading", "queued", "importing", "transcribing", "picking"].includes(project.status);

  return (
    <div>
      <Link href="/dashboard" className="-ml-2 inline-flex min-h-10 items-center gap-1 rounded-full px-2 text-sm font-medium text-ink-soft hover:text-ink">
        <ChevronLeft className="size-4" aria-hidden /> All projects
      </Link>
      <div className="relative mt-2 flex flex-wrap items-center gap-3">
        <div aria-hidden className="pointer-events-none absolute -left-10 -top-14 -z-10 h-40 w-96 max-w-full opacity-30">
          <div className="aurora-a absolute left-0 top-0 size-40 rounded-full bg-flame/50 blur-[80px]" />
          <div className="aurora-b absolute left-32 top-4 size-36 rounded-full bg-glow/50 blur-[80px]" />
        </div>
        <h1 className="blur-rise font-display text-3xl font-extrabold tracking-tight md:text-4xl">{project.title}</h1>
        <span className="blur-rise [animation-delay:120ms]"><StatusBadge status={project.status} /></span>
      </div>
      {project.durationSec && (
        <p className="blur-rise mt-1 text-sm text-ink-soft [animation-delay:180ms]">
          {fmt(project.durationSec)} long · {view.clips.length} clips
        </p>
      )}

      {view.demoTranscript && (
        <p className="mt-5 rounded-2xl bg-warn/10 px-4 py-3 text-sm text-warn ring-1 ring-warn/20">
          <strong>Demo transcript.</strong> No speech-to-text service is connected yet, so the captions and picks below
          use sample words, not what is actually said in this video.
        </p>
      )}

      {processing && <Processing detail={project.statusDetail} status={project.status} imported={project.imported} />}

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
          {view.chapters.length > 1 && (
            <ChapterList
              chapters={view.chapters}
              clips={view.clips}
              selected={chapter}
              busy={isSearching(project.statusDetail)}
              onSelect={setChapter}
              onFind={(idx) => act(() => call(`/api/projects/${project.id}/search`, "POST", { focus: "", chapter: idx }))}
            />
          )}
          {chapter !== null && shown.length === 0 && (
            <p className="mt-6 rounded-2xl bg-paper px-4 py-3 text-sm text-ink-soft">
              No clips from this chapter yet. Use “Find clips here” to look for some.
            </p>
          )}
          <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3 [&>*]:min-w-0">
            {shown.map((clip) => (
              <ClipCard
                key={clip.id}
                clip={clip}
                chapterTitle={clip.chapterIdx !== null ? view.chapters[clip.chapterIdx]?.title ?? null : null}
                settings={view.settings}
                onScripture={(scripture) => act(() => call(`/api/clips/${clip.id}`, "PATCH", { scripture }))}
                onAskApproval={async () => {
                  try {
                    const r = await call(`/api/clips/${clip.id}/approval`, "POST");
                    await refresh();
                    return r.url as string;
                  } catch (err) {
                    setToast(err instanceof Error ? err.message : "Something went wrong.");
                    return null;
                  }
                }}
                plan={view.plan}
                defaultStyle={view.captionStyle}
                onFraming={(framingMode, personCx) =>
                  act(() => call(`/api/clips/${clip.id}`, "PATCH", { framingMode, personCx }))
                }
                onEditCaptions={(edits, remember) =>
                  act(async () => {
                    const r = await call(`/api/projects/${project.id}/transcript`, "PATCH", { edits, remember });
                    const where = r.updatedClips === 1 ? "1 clip" : `${r.updatedClips} clips`;
                    const learned = r.remembered.length ? ` Added ${r.remembered.join(", ")} to your word list.` : "";
                    setToast(r.updatedClips ? `Captions fixed in ${where}.${learned}` : "No changes to save.");
                  })
                }
                onTrim={(start, end) => act(() => call(`/api/clips/${clip.id}`, "PATCH", { start, end }))}
                onDelete={() => act(() => call(`/api/clips/${clip.id}`, "PATCH", { deleted: true }))}
                onPost={(exportId) => setPosting({ exportId, clipTitle: clip.title })}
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

      {posting && (
        <ScheduleDialog
          exportId={posting.exportId}
          clipTitle={posting.clipTitle}
          accounts={view.accounts}
          existing={view.clips.flatMap((c) => c.exports).find((e) => e.id === posting.exportId)?.posts ?? []}
          onClose={() => setPosting(null)}
          onDone={(message) => {
            setPosting(null);
            setToast(message);
            refresh();
          }}
        />
      )}

      {toast && (
        <div role="status" data-testid="toast" className="rise fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-1/2 z-50 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-2xl bg-night px-5 py-3 text-center text-sm text-white shadow-lift lg:bottom-6 lg:ml-32">
          {toast}
        </div>
      )}
    </div>
  );
}

function Processing({ detail, status, imported }: { detail: string | null; status: string; imported: boolean }) {
  const steps = [
    imported ? ["importing", "Copying video"] : ["queued", "Uploaded"],
    ["transcribing", "Transcribing"],
    ["picking", "Finding moments"],
  ] as const;
  // An import waiting in the queue hasn't started copying yet: show the first step as current.
  const current = Math.max(0, steps.findIndex(([s]) => s === (imported && status === "queued" ? "importing" : status)));
  return (
    <div className="relative mt-8 overflow-hidden rounded-3xl bg-night p-6 text-white shadow-lift sm:p-8">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="aurora-a absolute -right-16 -top-20 size-72 rounded-full bg-flame/30 blur-[80px]" />
        <div className="aurora-b absolute -bottom-24 left-1/3 size-60 rounded-full bg-glow/15 blur-[80px]" />
      </div>
      <div aria-hidden className="wave relative flex h-14 items-end justify-between">
        {Array.from({ length: 40 }, (_, i) => (
          <span key={i} className="w-1 rounded-full bg-gradient-to-t from-flame to-glow sm:w-1.5" style={{ height: `${25 + ((i * 37) % 70)}%`, animationDelay: `${(i % 10) * -0.12}s` }} />
        ))}
      </div>
      <ol className="relative mt-6 grid grid-cols-3 gap-3 text-sm">
        {steps.map(([s, label], i) => (
          <li key={s} className="[animation:none]">
            <span className="block h-1.5 overflow-hidden rounded-full bg-white/15">
              <span className={`block h-full rounded-full bg-gradient-to-r from-flame to-glow ${i < current ? "w-full" : i === current ? "fill-bar" : "w-0"}`} />
            </span>
            <span className={`mt-2 flex items-center gap-1.5 ${i <= current ? "text-white" : "text-white/55"}`}>
              {i < current && <CheckCircle2 className="size-4 text-glow" aria-hidden />}
              {label}
            </span>
          </li>
        ))}
      </ol>
      <p className="relative mt-5 font-medium"><span className="sheen">{detail ?? "Working on it…"}</span></p>
      <p className="relative mt-1 text-sm text-white/70">
        You can leave this page. A one-hour video usually takes a few minutes.
      </p>
    </div>
  );
}

function TopicSearch({ detail, onSearch }: { projectId: string; detail: string | null; onSearch: (focus: string) => void }) {
  const [focus, setFocus] = useState("");
  const searching = isSearching(detail);
  return (
    <div className="ai-glow relative mt-8 overflow-hidden rounded-3xl bg-violet-soft p-4 ring-1 ring-violet/15 transition-shadow duration-300 focus-within:shadow-[0_0_0_6px_rgb(109_40_217/0.08)] sm:p-5">
      <label htmlFor="topic" className="relative mb-2 flex items-center gap-2 text-sm font-semibold text-ai">
        <Sparkles className="twinkle size-4" aria-hidden /> Find a clip about anything said in this video
      </label>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSearch(focus.trim());
        }}
        className="relative flex flex-col gap-3 sm:flex-row"
      >
        <input
          id="topic"
          className="field flex-1 border-violet/20 focus:border-violet focus:ring-violet/15"
          placeholder='Find a clip about… e.g. "forgiveness", "the story about my father", "pricing"'
          value={focus}
          onChange={(e) => setFocus(e.target.value)}
          maxLength={200}
          disabled={searching}
        />
        <button data-testid="topic-search" className="btn bg-violet text-white hover:bg-violet/90" disabled={searching}>
          {searching ? "Searching…" : focus.trim() ? "Find clips" : "Find more clips"}
        </button>
      </form>
      {detail && !searching && detail.match(/^(Found|No)/) && <p role="status" className="mt-2 text-sm text-ai">{detail}</p>}
    </div>
  );
}

function ClipCard({
  clip,
  chapterTitle,
  settings,
  onScripture,
  onAskApproval,
  plan,
  defaultStyle,
  onFraming,
  onEditCaptions,
  onTrim,
  onDelete,
  onExport,
  onPost,
}: {
  clip: ClipView;
  chapterTitle: string | null;
  settings: View["settings"];
  onScripture: (scripture: ClipView["scriptureSettings"]) => Promise<void>;
  onAskApproval: () => Promise<string | null>;
  plan: string;
  defaultStyle: string;
  onFraming: (mode: string, personCx?: number) => Promise<void>;
  onEditCaptions: (edits: { sentence: number; text: string }[], remember: boolean) => Promise<void>;
  onTrim: (start: number, end: number) => Promise<void>;
  onDelete: () => Promise<void>;
  onExport: (aspect: string, captionStyle: string) => Promise<void>;
  onPost: (exportId: string) => void;
}) {
  const [showText, setShowText] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [aspect, setAspect] = useState("9:16");
  const [style, setStyle] = useState(defaultStyle);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const length = clip.endSec - clip.startSec;
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    await fn();
    setBusy(false);
  };

  return (
    <article id={`clip-${clip.id}`} className="card flex scroll-mt-24 flex-col overflow-hidden transition duration-300 hover:-translate-y-1 hover:shadow-lift" data-testid="clip-card">
      <div className="relative aspect-[9/16] max-h-[460px] bg-stage">
        {clip.previewUrl && clip.previewStatus === "ready" ? (
          <video src={clip.previewUrl} controls playsInline preload="metadata" className="h-full w-full object-contain" />
        ) : (
          <div className={`grid h-full place-items-center px-6 text-center text-sm text-white/60 ${clip.previewStatus === "failed" ? "" : "skeleton-dark"}`}>
            {clip.previewStatus === "failed" ? "Preview couldn't be made." : <span className="sheen">Making a preview…</span>}
          </div>
        )}
        <span className="chip absolute left-3 top-3 bg-black/50 text-white backdrop-blur-sm">{fmt(length)}</span>
        {clip.focus && (
          <span className="chip absolute right-3 top-3 max-w-[60%] truncate bg-glow text-night">
            {clip.focus}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-5">
        <h3 className="font-display text-lg font-bold leading-snug">{clip.title}</h3>
        <p className="mt-1 text-sm text-ink-soft" data-testid="clip-range">
          {fmt(clip.startSec)}–{fmt(clip.endSec)} in the full video
          {chapterTitle && <> · {chapterTitle}</>}
        </p>

        <dl className="mt-4 space-y-2 rounded-2xl bg-violet-soft/60 p-3.5 text-sm ring-1 ring-violet/10">
          <p className="chip -ml-1 mb-1 bg-surface text-ai">
            <Sparkles className="twinkle size-3" aria-hidden /> Why this clip
          </p>
          <div>
            <dt className="inline font-semibold">Hook: </dt>
            <dd className="inline text-ink-soft">{clip.hook}</dd>
          </div>
          <div>
            <dt className="inline font-semibold">Payoff: </dt>
            <dd className="inline text-ink-soft">{clip.payoff}</dd>
          </div>
          <div>
            <dt className="inline font-semibold">Why: </dt>
            <dd className="inline text-ink-soft">{clip.reason}</dd>
          </div>
        </dl>

        {clip.contextWarning && (
          <p className="mt-3 flex gap-2 rounded-2xl bg-warn/10 px-3.5 py-2.5 text-sm text-warn ring-1 ring-warn/20">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span><strong>Check the context.</strong> {clip.contextWarning}</span>
          </p>
        )}

        <div className="mt-3 flex flex-wrap gap-1">
          <button className="-ml-2 inline-flex min-h-10 items-center gap-1.5 rounded-full px-2.5 text-sm font-medium text-ink-soft hover:bg-paper hover:text-ink" aria-expanded={showText} onClick={() => { setShowText(!showText); setEditing(false); }}>
            <FileText className="size-4" aria-hidden />
            {showText ? "Hide what's said" : "Read what's said"}
          </button>
          <button className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-2.5 text-sm font-medium text-ink-soft hover:bg-paper hover:text-ink" aria-expanded={editing} onClick={() => { setEditing(!editing); setShowText(false); }}>
            <PencilLine className="size-4" aria-hidden />
            {editing ? "Close caption editor" : "Fix captions"}
          </button>
        </div>
        {showText && (
          <div className="mt-2 max-h-48 overflow-y-auto rounded-2xl bg-paper p-3.5 text-sm leading-relaxed">
            {clip.before && <p className="italic text-ink-soft">…{clip.before}</p>}
            <p className="my-1">{clip.text}</p>
            {clip.after && <p className="italic text-ink-soft">{clip.after}…</p>}
          </div>
        )}
        {editing && (
          <CaptionEditor
            key={clip.sentences.map((x) => x.text).join("|")}
            sentences={clip.sentences}
            onSave={(edits, remember) => run(async () => { await onEditCaptions(edits, remember); setEditing(false); })}
            busy={busy}
          />
        )}

        <ScripturePanel clip={clip} defaults={settings} disabled={busy} onSave={(next) => run(() => onScripture(next))} />

        <FramingPicker clip={clip} disabled={busy} onChoose={(mode, cx) => run(() => onFraming(mode, cx))} />

        <p className="mb-1.5 mt-4 text-sm font-medium">Length</p>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <TrimButton label="+ Sentence before" title={clip.before} disabled={busy || !clip.before} onClick={() => run(() => onTrim(-1, 0))} />
          <TrimButton label="+ Sentence after" title={clip.after} disabled={busy || !clip.after} onClick={() => run(() => onTrim(0, 1))} />
          <TrimButton label="− First sentence" disabled={busy || clip.startSentence === clip.endSentence} onClick={() => run(() => onTrim(1, 0))} />
          <TrimButton label="− Last sentence" disabled={busy || clip.startSentence === clip.endSentence} onClick={() => run(() => onTrim(0, -1))} />
        </div>

        <div className="mt-auto pt-5">
          {exporting ? (
            <div className="space-y-4 rounded-2xl bg-paper p-4">
              <Choice label="Shape" value={aspect} onChange={setAspect} options={ASPECTS} />
              <Choice label="Captions" value={style} onChange={setStyle} options={CAPTION_STYLES} />
              <p className="text-sm text-ink-soft">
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
              <button className="btn-ghost px-4" onClick={() => confirm("Remove this clip?") && run(onDelete)} aria-label="Remove clip">
                <Trash2 className="size-4" aria-hidden /> Remove
              </button>
            </div>
          )}

          <ApprovalPanel
            approval={clip.approval}
            required={settings.requireApproval}
            approverName={settings.approverName}
            title={clip.title}
            ready={clip.previewStatus === "ready"}
            onAsk={onAskApproval}
          />

          {clip.exports.length > 0 && (
            <ul className="mt-4 space-y-2 text-sm">
              {clip.exports.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-2xl bg-paper px-3.5 py-3">
                  <span className="font-medium">
                    {e.aspect} · {CAPTION_STYLES.find((s) => s.id === e.captionStyle)?.label ?? e.captionStyle}
                    {e.framing && e.framing !== "center" && ` · ${FRAMING_LABEL[e.framing] ?? e.framing}`}
                  </span>
                  {e.status === "done" ? (
                    <span className="flex w-full flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className="btn-primary btn-sm"
                        onClick={() => onPost(e.id)}
                        disabled={settings.requireApproval && clip.approval.state !== "approved"}
                        title={settings.requireApproval && clip.approval.state !== "approved" ? "Needs approval before posting" : undefined}
                      >
                        <Send className="size-4" aria-hidden /> Post
                      </button>
                      <a href={`/api/exports/${e.id}/download`} className="btn-ghost btn-sm">
                        <Download className="size-4" aria-hidden /> Download
                      </a>
                      {e.posts.length > 0 && (
                        <Link href="/calendar" className="ml-auto text-sm font-medium text-ink-soft hover:text-ink">
                          {e.posts.every((p) => p.status === "published") ? "Posted" : "Scheduled"} on {e.posts.length}
                        </Link>
                      )}
                    </span>
                  ) : e.status === "failed" ? (
                    <span className="text-bad" title={e.error ?? undefined}>Failed · refunded</span>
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
      className="min-h-10 rounded-xl border border-line bg-surface px-2 py-2 font-medium transition-colors duration-200 hover:border-ink/30 hover:bg-paper disabled:opacity-40"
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
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            title={o.hint}
            onClick={() => onChange(o.id)}
            aria-pressed={value === o.id}
            className={`min-h-10 rounded-full px-4 text-sm font-medium ring-1 transition-colors duration-200 ${
              value === o.id ? "bg-ink text-paper ring-ink" : "bg-surface text-ink ring-line hover:ring-ink/30"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

const FRAMING_LABEL: Record<string, string> = { follow: "Tracked", split: "Split screen", fit: "Whole frame" };

/** Who stays in frame. Auto decides per shape; the rest are the user's call. */
function FramingPicker({ clip, disabled, onChoose }: { clip: ClipView; disabled: boolean; onChoose: (mode: string, cx?: number) => void }) {
  const people = clip.people.filter((p) => p.thumbUrl);
  const chosenPerson =
    clip.framingMode === "person" && clip.framingPersonCx !== null && people.length
      ? people.reduce((a, b) => (Math.abs(b.cx - clip.framingPersonCx!) < Math.abs(a.cx - clip.framingPersonCx!) ? b : a))
      : null;
  const chip = (active: boolean) =>
    `min-h-10 rounded-full px-3.5 text-sm font-medium ring-1 transition-colors duration-200 disabled:opacity-40 ${
      active ? "bg-ink text-paper ring-ink" : "bg-surface text-ink ring-line hover:ring-ink/30"
    }`;
  return (
    <fieldset className="mt-4" data-testid="framing">
      <legend className="mb-2 text-sm font-medium">Who&apos;s in frame</legend>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={chip(clip.framingMode === "auto")} disabled={disabled} onClick={() => onChoose("auto")}
          title="Follows whoever is speaking, or picks the best layout">
          Auto
        </button>
        {people.map((p, n) => (
          <button key={p.id} type="button" disabled={disabled} onClick={() => onChoose("person", p.cx)}
            title={`Keep person ${n + 1} in frame`} aria-label={`Keep person ${n + 1} in frame`}
            aria-pressed={chosenPerson?.id === p.id}
            className={`size-10 overflow-hidden rounded-full ring-2 transition disabled:opacity-40 ${
              chosenPerson?.id === p.id ? "ring-brand" : "ring-line hover:ring-ink/30"
            }`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- signed storage URL */}
            <img src={p.thumbUrl!} alt="" className="size-full object-cover" />
          </button>
        ))}
        {people.length >= 2 && (
          <button type="button" className={chip(clip.framingMode === "split")} disabled={disabled} onClick={() => onChoose("split")}
            title="Two people, one above the other (vertical clips)">
            Split
          </button>
        )}
        <button type="button" className={chip(clip.framingMode === "fit")} disabled={disabled} onClick={() => onChoose("fit")}
          title="The whole picture over a blurred background">
          Whole frame
        </button>
        <button type="button" className={chip(clip.framingMode === "center")} disabled={disabled} onClick={() => onChoose("center")}
          title="A fixed crop from the middle">
          Centre
        </button>
      </div>
      {clip.previewStatus === "ready" && clip.people.length === 0 && clip.framingMode === "auto" && (
        <p className="mt-1.5 text-sm text-ink-soft">No faces found, so this clip is centred.</p>
      )}
    </fieldset>
  );
}

/** Fix a word once and it's fixed in every clip that uses it. */
function CaptionEditor({
  sentences,
  onSave,
  busy,
}: {
  sentences: { i: number; text: string }[];
  onSave: (edits: { sentence: number; text: string }[], remember: boolean) => void;
  busy: boolean;
}) {
  const [texts, setTexts] = useState(() => sentences.map((s) => s.text));
  const [remember, setRemember] = useState(true);
  const edits = sentences
    .map((s, k) => ({ sentence: s.i, text: texts[k].replace(/\s+/g, " ").trim() }))
    .filter((e, k) => e.text !== sentences[k].text);
  const empty = texts.some((t) => !t.trim());
  return (
    <div className="mt-2 space-y-2.5 rounded-2xl bg-paper p-3.5" data-testid="caption-editor">
      <p className="text-sm text-ink-soft">
        Correct names, scripture references and words in any language. The fix applies to every clip with these sentences.
      </p>
      {sentences.map((s, k) => (
        <textarea
          key={s.i}
          aria-label={`Sentence ${k + 1}`}
          className="field min-h-0 resize-y py-2 text-sm leading-relaxed"
          rows={Math.min(4, Math.ceil(texts[k].length / 48) || 1)}
          value={texts[k]}
          maxLength={600}
          onChange={(e) => setTexts(texts.map((t, j) => (j === k ? e.target.value : t)))}
        />
      ))}
      <label className="flex min-h-10 items-center gap-2.5 text-sm">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        Remember corrected names and words for future uploads
      </label>
      {empty && <p role="alert" className="text-sm text-bad">A sentence can&apos;t be empty. Trim the clip to leave one out.</p>}
      <button className="btn-primary btn-sm" disabled={busy || empty || edits.length === 0} onClick={() => onSave(edits, remember)}>
        {edits.length > 1 ? `Save ${edits.length} fixes` : "Save fix"}
      </button>
    </div>
  );
}
