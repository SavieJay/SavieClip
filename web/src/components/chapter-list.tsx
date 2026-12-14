"use client";

import { ListTree, Search } from "lucide-react";
import type { ChapterView, ClipView } from "@/lib/project-view";

const fmt = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(Math.floor(s % 60)).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
};

export const CHAPTER_KINDS: Record<string, string> = {
  worship: "Worship",
  prayer: "Prayer",
  reading: "Reading",
  teaching: "Teaching",
  story: "Story",
  altar_call: "Altar call",
  testimony: "Testimony",
  announcements: "Announcements",
  offering: "Offering",
  intro: "Intro",
  discussion: "Discussion",
  ad: "Ad read",
  outro: "Outro",
  other: "Other",
};

/** Parts we don't pick clips from unless asked. Mirrors SKIP_KINDS in the worker. */
const SKIPPED = new Set(["worship", "announcements", "offering", "ad"]);

/** The video as a table of contents: filter clips by chapter, or look for clips inside one. */
export function ChapterList({
  chapters,
  clips,
  selected,
  busy,
  onSelect,
  onFind,
}: {
  chapters: ChapterView[];
  clips: ClipView[];
  selected: number | null;
  busy: boolean;
  onSelect: (idx: number | null) => void;
  onFind: (idx: number) => void;
}) {
  const counts = new Map<number, number>();
  for (const c of clips) if (c.chapterIdx !== null) counts.set(c.chapterIdx, (counts.get(c.chapterIdx) ?? 0) + 1);
  const current = selected === null ? null : chapters.find((c) => c.idx === selected) ?? null;

  return (
    <section className="card mt-6 p-4 sm:p-5" aria-labelledby="chapters-title" data-testid="chapters">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="chapters-title" className="flex items-center gap-2 font-display text-lg font-bold">
          <ListTree className="size-5 text-violet" aria-hidden /> Chapters
        </h2>
        {selected !== null && (
          <button type="button" className="btn-ghost btn-sm" onClick={() => onSelect(null)}>
            Show all {clips.length} clips
          </button>
        )}
      </div>
      <ol className="mt-3 flex snap-x gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]">
        {chapters.map((ch) => {
          const n = counts.get(ch.idx) ?? 0;
          const active = selected === ch.idx;
          return (
            <li key={ch.idx} className="snap-start">
              <button
                type="button"
                onClick={() => onSelect(active ? null : ch.idx)}
                aria-pressed={active}
                title={ch.summary || undefined}
                className={`flex min-h-16 w-52 flex-col items-start rounded-2xl px-3.5 py-2.5 text-left ring-1 transition-colors duration-200 ${
                  active ? "bg-ink text-white ring-ink" : "bg-paper ring-line hover:ring-ink/30"
                }`}
              >
                <span className={`text-xs font-medium ${active ? "text-white/70" : "text-ink-soft"}`}>
                  {fmt(ch.startSec)} · {CHAPTER_KINDS[ch.kind] ?? ch.kind}
                </span>
                <span className="mt-0.5 line-clamp-2 text-sm font-semibold leading-snug">{ch.title}</span>
                <span className={`mt-1 text-xs ${active ? "text-white/70" : "text-ink-soft"}`}>
                  {n ? `${n} clip${n === 1 ? "" : "s"}` : SKIPPED.has(ch.kind) ? "Skipped when picking" : "No clips yet"}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {current && (
        <div className="mt-3 flex flex-col gap-3 rounded-2xl bg-violet-soft/60 p-3.5 ring-1 ring-violet/10 sm:flex-row sm:items-center">
          <p className="flex-1 text-sm">
            <span className="font-semibold">{current.title}</span>
            <span className="text-ink-soft"> · {fmt(current.startSec)}–{fmt(current.endSec)}</span>
            {current.summary && <span className="block text-ink-soft">{current.summary}</span>}
          </p>
          <button type="button" className="btn-secondary btn-sm shrink-0" disabled={busy} onClick={() => onFind(current.idx)}>
            <Search className="size-4" aria-hidden /> {busy ? "Searching…" : "Find clips here"}
          </button>
        </div>
      )}
    </section>
  );
}
