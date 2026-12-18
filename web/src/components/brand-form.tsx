"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { BrandValues } from "@/lib/brand";
import {
  CAPTION_POSITIONS,
  CAPTION_STYLES,
  FONTS,
  LOGO_POSITIONS,
  LOGO_SIZES,
  STYLE_COLOURS,
} from "@/lib/options";

const SAMPLE = ["Your", "breakthrough", "is", "closer", "than", "you", "think."];

export function BrandForm({
  initial,
  initialLogoUrl,
  fontFamilies,
}: {
  initial: BrandValues;
  initialLogoUrl: string | null;
  fontFamilies: Record<string, string>;
}) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [logoUrl, setLogoUrl] = useState(initialLogoUrl);
  const [showEnd, setShowEnd] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const set = <K extends keyof BrandValues>(k: K, value: BrandValues[K]) => setV((old) => ({ ...old, [k]: value }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatus(null);
    const res = await fetch("/api/brand", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(v),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    setStatus(res.ok ? "Saved. Your recent clips' previews are updating." : data.error ?? "Couldn't save. Please try again.");
    if (res.ok) router.refresh();
  }

  async function upload(f: File) {
    setStatus(null);
    if (f.size > 2 * 1024 * 1024) return setStatus("Logos can be up to 2 MB.");
    setBusy(true);
    const res = await fetch("/api/brand/logo", { method: "POST", body: f, headers: { "Content-Type": f.type } });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setStatus(data.error ?? "Couldn't upload the logo.");
    setLogoUrl(data.logoUrl);
    setStatus("Logo saved.");
  }

  async function removeLogo() {
    setBusy(true);
    const res = await fetch("/api/brand/logo", { method: "DELETE" });
    setBusy(false);
    if (res.ok) {
      setLogoUrl(null);
      setStatus("Logo removed.");
    }
  }

  const defaults = STYLE_COLOURS[v.captionStyle];
  const customColours = v.textColor !== null || v.highlightColor !== null;

  return (
    <form onSubmit={save} className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[1fr_340px] [&>*]:min-w-0">
      <div className="stagger space-y-6">
        <section className="card space-y-5 p-6 transition-shadow duration-300 focus-within:shadow-lift">
          <h2 className="font-display text-xl font-bold">Captions</h2>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="style">Style</label>
              <select id="style" className="field" value={v.captionStyle}
                onChange={(e) => set("captionStyle", e.target.value as BrandValues["captionStyle"])}>
                {CAPTION_STYLES.map((s) => <option key={s.id} value={s.id}>{s.label}: {s.hint}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="font">Font</label>
              <select id="font" className="field" value={v.font} onChange={(e) => set("font", e.target.value as BrandValues["font"])}>
                {FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
              </select>
            </div>
            <div>
              <span className="label">Position</span>
              <div className="flex flex-wrap gap-2">
                {CAPTION_POSITIONS.map((p) => (
                  <button key={p.id} type="button" onClick={() => set("captionPosition", p.id)}
                    className={`btn-sm ${v.captionPosition === p.id ? "btn-primary" : "btn-ghost"}`}
                    aria-pressed={v.captionPosition === p.id}>
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="label">Colours</span>
              <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
                <input type="checkbox" className="size-5 accent-brand" checked={customColours}
                  onChange={(e) =>
                    setV((old) => e.target.checked
                      ? { ...old, textColor: defaults.text, highlightColor: defaults.highlight }
                      : { ...old, textColor: null, highlightColor: null })} />
                Use my brand colours
              </label>
              {customColours && (
                <div className="mt-2 flex flex-wrap gap-4 text-sm">
                  <label className="flex items-center gap-2">
                    <input type="color" className="size-10 cursor-pointer rounded-xl border border-line bg-surface p-1 transition-transform duration-200 hover:scale-110" value={v.textColor ?? defaults.text} onChange={(e) => set("textColor", e.target.value)} />
                    Text
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="color" className="size-10 cursor-pointer rounded-xl border border-line bg-surface p-1 transition-transform duration-200 hover:scale-110" value={v.highlightColor ?? defaults.highlight}
                      onChange={(e) => set("highlightColor", e.target.value)} />
                    Spoken word
                  </label>
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="card space-y-5 p-6 transition-shadow duration-300 focus-within:shadow-lift">
          <div>
            <h2 className="font-display text-xl font-bold">Logo</h2>
            <p className="mt-1 text-sm text-ink-soft">A PNG with a transparent background looks best. Up to 2 MB.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
            <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => file.current?.click()}>
              {logoUrl ? "Replace logo" : "Upload logo"}
            </button>
            {logoUrl && (
              <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={removeLogo}>Remove</button>
            )}
          </div>
          {logoUrl && (
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="lpos">Corner</label>
                <select id="lpos" className="field" value={v.logoPosition}
                  onChange={(e) => set("logoPosition", e.target.value as BrandValues["logoPosition"])}>
                  {LOGO_POSITIONS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="lsize">Size</label>
                <select id="lsize" className="field" value={v.logoSize}
                  onChange={(e) => set("logoSize", e.target.value as BrandValues["logoSize"])}>
                  {LOGO_SIZES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </div>
            </div>
          )}
        </section>

        <section className="card p-6 transition-shadow duration-300 focus-within:shadow-lift">
          <label className="font-display text-xl font-bold" htmlFor="end">End card</label>
          <p className="mt-1 text-sm text-ink-soft">
            Shown over the last 3 seconds of every clip. Tell people where to find you: service times, your handle, a website.
          </p>
          <input id="end" className="field mt-4" maxLength={80} placeholder="Join us Sundays 9am · @gracechurchlagos"
            value={v.endCardText} onChange={(e) => set("endCardText", e.target.value)}
            onFocus={() => setShowEnd(true)} onBlur={() => setShowEnd(false)} />
          <p className="mt-1.5 text-right text-sm text-ink-soft">{v.endCardText.length}/80</p>
        </section>

        <div className="flex items-center gap-3">
          <button className="btn-primary" disabled={busy}>{busy ? "Saving…" : "Save brand kit"}</button>
          {status && <p className="text-sm text-ink-soft" role="status">{status}</p>}
        </div>
      </div>

      <aside className="blur-rise relative overflow-hidden rounded-3xl bg-stage p-5 shadow-lift [animation-delay:150ms] lg:sticky lg:top-6 lg:self-start">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="aurora-a absolute -right-16 -top-16 size-56 rounded-full bg-flame/30 blur-[70px]" />
          <div className="aurora-b absolute -bottom-16 -left-10 size-48 rounded-full bg-glow/15 blur-[70px]" />
        </div>
        <p className="relative mb-3 flex items-center justify-center gap-2 text-sm font-medium text-white/80">
          <span aria-hidden className="relative flex size-2">
            <span className="live-ping absolute inline-flex size-full rounded-full bg-flame opacity-75" />
            <span className="relative inline-flex size-2 rounded-full bg-flame" />
          </span>
          Live preview
        </p>
        <div className="relative rounded-[1.6rem] p-1.5 ring-1 ring-white/10">
          <Preview v={v} logoUrl={logoUrl} fontFamily={fontFamilies[v.font]} showEnd={showEnd} />
        </div>
        <div className="relative mt-4 flex justify-center gap-2">
          <button type="button" aria-pressed={!showEnd} className={`btn-sm ${showEnd ? "btn-ghost" : "btn-primary"}`} onClick={() => setShowEnd(false)}>
            Captions
          </button>
          <button type="button" aria-pressed={showEnd} className={`btn-sm ${showEnd ? "btn-primary" : "btn-ghost"}`} onClick={() => setShowEnd(true)}
            disabled={!v.endCardText.trim()}>
            End card
          </button>
        </div>
      </aside>
    </form>
  );
}

const LOGO_WIDTH = { small: "12%", medium: "18%", large: "26%" } as const;

/** A rough stand-in for the rendered video: same proportions, fonts and colours as the worker uses. */
function Preview({ v, logoUrl, fontFamily, showEnd }: { v: BrandValues; logoUrl: string | null; fontFamily: string; showEnd: boolean }) {
  const [active, setActive] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setActive((a) => (a + 1) % SAMPLE.length), 450);
    return () => clearInterval(t);
  }, []);
  const colours = STYLE_COLOURS[v.captionStyle];
  const text = v.textColor ?? colours.text;
  const highlight = v.highlightColor ?? colours.highlight;
  const style = v.captionStyle;
  const size = style === "bold" ? 0.08 : style === "clean" ? 0.066 : 0.064; // fraction of the width, as in the worker
  const end = showEnd && v.endCardText.trim();
  const corner = v.logoPosition;

  return (
    <div className="relative mx-auto aspect-[9/16] w-full max-w-[300px] overflow-hidden rounded-2xl bg-gradient-to-b from-[#3b4a5c] via-[#2a3442] to-[#161b22] shadow-lg [container-type:inline-size]"
      aria-label="Preview of your brand kit">
      {/* A speaker's silhouette, so the captions sit over something. */}
      <div className="absolute bottom-0 left-1/2 h-[46%] w-[70%] -translate-x-1/2 rounded-t-[45%] bg-[#0f1318]/70" />
      <div className="absolute left-1/2 top-[30%] h-[19%] w-[34%] -translate-x-1/2 rounded-full bg-[#0f1318]/70" />

      {logoUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- signed storage URL, not a static asset
        <img src={logoUrl} alt="Your logo" className="absolute h-auto"
          style={{
            width: LOGO_WIDTH[v.logoSize],
            top: corner.startsWith("top") ? "4.5cqw" : undefined,
            bottom: corner.startsWith("bottom") ? "4.5cqw" : undefined,
            left: corner.endsWith("left") ? "4.5cqw" : undefined,
            right: corner.endsWith("right") ? "4.5cqw" : undefined,
          }} />
      )}

      {end ? (
        <div className="rise absolute inset-0 flex items-center justify-center px-[8%] text-center">
          <span className="bg-black/60 px-[3cqw] py-[1.5cqw] text-white" style={{ fontFamily, fontSize: "7.5cqw", lineHeight: 1.25 }}>
            {v.endCardText}
          </span>
        </div>
      ) : style !== "none" ? (
        <div className={`absolute inset-x-[8%] text-center ${v.captionPosition === "middle" ? "top-1/2 -translate-y-1/2" : "bottom-[24%]"}`}
          style={{ fontFamily, fontSize: `${size * 100}cqw`, lineHeight: 1.2, color: text }}>
          <span className={style === "boxed" ? "box-decoration-clone bg-[#101014]/80 px-[1.5cqw]" : ""}
            style={style === "boxed" ? undefined : { WebkitTextStroke: `${size * 6}cqw #000`, paintOrder: "stroke fill" }}>
            {SAMPLE.map((w, i) => (
              <span key={i} className="transition-colors duration-200" style={i === active ? { color: highlight } : undefined}>
                {style === "bold" ? w.toUpperCase() : w}{i < SAMPLE.length - 1 ? " " : ""}
              </span>
            ))}
          </span>
        </div>
      ) : null}
    </div>
  );
}
