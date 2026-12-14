"use client";

import { BookOpen, Eye, EyeOff, PencilLine } from "lucide-react";
import { useState } from "react";
import type { ClipView } from "@/lib/project-view";

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export const TRANSLATIONS = [
  { id: "KJV", label: "King James (KJV)" },
  { id: "BSB", label: "Berean Standard (BSB)" },
] as const;

type Settings = ClipView["scriptureSettings"];

/** Verse cards for the references said in this clip: on or off, which translation, and the wording. */
export function ScripturePanel({
  clip,
  defaults,
  disabled,
  onSave,
}: {
  clip: ClipView;
  defaults: { scriptureCards: boolean; scriptureTranslation: string };
  disabled: boolean;
  onSave: (next: Settings) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  if (clip.scripture.length === 0) return null;

  const s = clip.scriptureSettings;
  const on = s.on ?? defaults.scriptureCards;
  const translation = s.translation ?? defaults.scriptureTranslation;
  const hidden = new Set(s.hidden ?? []);
  const save = (patch: Partial<Settings>) => onSave({ ...s, ...patch });

  return (
    <section className="mt-4 rounded-2xl bg-paper p-3.5" data-testid="scripture">
      <div className="flex items-center justify-between gap-3">
        <h4 className="flex items-center gap-2 text-sm font-semibold">
          <BookOpen className="size-4 text-violet" aria-hidden /> Scripture on screen
        </h4>
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input type="checkbox" checked={on} disabled={disabled} onChange={(e) => save({ on: e.target.checked })} />
          Show verses
        </label>
      </div>
      {on && (
        <>
          <label className="mt-1 flex items-center gap-2 text-sm">
            <span className="text-ink-soft">Translation</span>
            <select
              className="field min-h-10 w-auto py-1.5 text-sm"
              value={translation}
              disabled={disabled}
              onChange={(e) => save({ translation: e.target.value })}
            >
              {TRANSLATIONS.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
          </label>
          <ul className="mt-2 space-y-2">
            {clip.scripture.map((card) => {
              const isHidden = hidden.has(card.ref);
              const custom = s.text?.[card.ref];
              return (
                <li key={card.ref} className={`rounded-xl bg-white p-3 text-sm ring-1 ring-line ${isHidden ? "opacity-60" : ""}`}>
                  <p className="flex items-center justify-between gap-2">
                    <span className="font-semibold">
                      {card.ref} <span className="font-normal text-ink-soft">· at {fmt(card.at)}</span>
                    </span>
                    <span className="flex gap-1">
                      <button
                        type="button"
                        className="grid size-10 place-items-center rounded-full text-ink-soft hover:bg-paper hover:text-ink"
                        aria-label={`Edit the wording of ${card.ref}`}
                        disabled={disabled || isHidden}
                        onClick={() => {
                          setEditing(card.ref);
                          setDraft(custom ?? card.texts[translation] ?? card.text);
                        }}
                      >
                        <PencilLine className="size-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        className="grid size-10 place-items-center rounded-full text-ink-soft hover:bg-paper hover:text-ink"
                        aria-label={isHidden ? `Show ${card.ref}` : `Hide ${card.ref}`}
                        aria-pressed={!isHidden}
                        disabled={disabled}
                        onClick={() =>
                          save({ hidden: isHidden ? [...hidden].filter((r) => r !== card.ref) : [...hidden, card.ref] })
                        }
                      >
                        {isHidden ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                      </button>
                    </span>
                  </p>
                  {editing === card.ref ? (
                    <div className="mt-2 space-y-2">
                      <textarea
                        aria-label={`Wording for ${card.ref}`}
                        className="field min-h-24 text-sm"
                        value={draft}
                        maxLength={600}
                        onChange={(e) => setDraft(e.target.value)}
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="btn-primary btn-sm"
                          disabled={disabled || !draft.trim()}
                          onClick={() => {
                            save({ text: { ...s.text, [card.ref]: draft.trim() } });
                            setEditing(null);
                          }}
                        >
                          Save wording
                        </button>
                        {custom && (
                          <button
                            type="button"
                            className="btn-ghost btn-sm"
                            disabled={disabled}
                            onClick={() => {
                              const text = { ...s.text };
                              delete text[card.ref];
                              save({ text });
                              setEditing(null);
                            }}
                          >
                            Use {translation} wording
                          </button>
                        )}
                        <button type="button" className="btn-ghost btn-sm" onClick={() => setEditing(null)}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-1 leading-relaxed text-ink-soft">{isHidden ? "Hidden from this clip." : card.text}</p>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-ink-soft">The card appears when the reference is said, for about 7 seconds.</p>
        </>
      )}
    </section>
  );
}
