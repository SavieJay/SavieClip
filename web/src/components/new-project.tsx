"use client";

import { Clock, FileVideo, Link2, UploadCloud } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { checkImportLink } from "@/lib/import-link";
import { CONTENT_TYPES, LANGUAGES } from "@/lib/options";
import { uploadVideo } from "@/lib/upload-client";

const formatSize = (bytes: number) =>
  bytes > 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`;

export function NewProject({
  defaultLanguage,
  open = true,
  importUrl = "",
}: {
  defaultLanguage: string;
  open?: boolean;
  importUrl?: string;
}) {
  const [mode, setMode] = useState<"file" | "link">(importUrl ? "link" : "file");
  if (!open) return <UploadsClosed />;
  return (
    <section className="card p-6" aria-labelledby="new-project-title">
      <h2 id="new-project-title" className="font-display text-2xl font-bold tracking-tight">New project</h2>
      <p className="mt-1 text-sm text-ink-soft">Add a sermon, podcast, livestream or talk, up to 4 hours long.</p>
      <div role="tablist" aria-label="How to add the video" className="mt-4 inline-flex rounded-xl bg-paper p-1 ring-1 ring-line">
        {(
          [
            ["file", "Upload a file", UploadCloud],
            ["link", "Import from a link", Link2],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={mode === id}
            aria-controls={`panel-${id}`}
            onClick={() => setMode(id)}
            className={`flex min-h-10 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold transition-colors duration-150 ${
              mode === id ? "bg-surface text-ink shadow-card" : "text-ink-soft hover:text-ink"
            }`}
          >
            <Icon className="size-4" aria-hidden /> {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${mode}`} aria-labelledby={`tab-${mode}`}>
        {mode === "file" ? <UploadForm defaultLanguage={defaultLanguage} /> : <ImportForm defaultLanguage={defaultLanguage} initialUrl={importUrl} />}
      </div>
    </section>
  );
}

function VideoDetails({ defaultLanguage }: { defaultLanguage: string }) {
  return (
    <>
      <div>
        <label className="label" htmlFor="language">Main language spoken</label>
        <select id="language" name="language" className="field" defaultValue={defaultLanguage}>
          {LANGUAGES.map((l) => (
            <option key={l.id} value={l.id}>{l.label}</option>
          ))}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="kind">What kind of video is it?</label>
        <select id="kind" name="kind" className="field" defaultValue="sermon">
          {CONTENT_TYPES.map((c) => (
            <option key={c.id} value={c.id}>{c.label}</option>
          ))}
        </select>
      </div>
    </>
  );
}

function ImportForm({ defaultLanguage, initialUrl }: { defaultLanguage: string; initialUrl: string }) {
  const router = useRouter();
  const [url, setUrl] = useState(initialUrl);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Checked as you type so YouTube links get the Studio steps straight away. The server checks again.
  const check = url.trim() ? checkImportLink(url, { allowHttp: true }) : null;
  const hint = check && !check.ok ? check.error : null;

  async function start(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const res = await fetch("/api/projects/import", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url, title: title || undefined, language: form.get("language"), kind: form.get("kind") }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBusy(false);
      setError(data.error ?? "That didn't work. Please try again.");
      return;
    }
    router.push(`/projects/${data.projectId}`);
  }

  return (
    <form onSubmit={start} className="mt-5">
      <label className="label" htmlFor="import-url">Link to the video</label>
      <input
        id="import-url"
        type="url"
        inputMode="url"
        className="field"
        placeholder="https://drive.google.com/file/d/…"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        aria-describedby="import-help"
        required
      />
      <p id="import-help" className={`mt-2 text-sm ${hint ? "text-warn" : "text-ink-soft"}`} role={hint ? "status" : undefined}>
        {hint ??
          (check?.ok
            ? `We'll copy it from ${check.source}. Make sure it's shared so that anyone with the link can view it.`
            : "Google Drive, Dropbox, or a direct link to a video file. We copy it for you, so you don't use your own data uploading it.")}
      </p>
      {check?.ok && (
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-3">
            <label className="label" htmlFor="import-title">Title <span className="font-normal text-ink-soft">(optional)</span></label>
            <input id="import-title" className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} />
          </div>
          <VideoDetails defaultLanguage={defaultLanguage} />
        </div>
      )}
      {error && <p role="alert" className="mt-4 rounded-xl bg-bad/10 px-3.5 py-2.5 text-sm text-bad">{error}</p>}
      {check?.ok && (
        <button className="btn-primary mt-5 w-full sm:w-auto" disabled={busy}>
          {busy ? "Starting…" : "Import and find clips"}
        </button>
      )}
    </form>
  );
}

function UploadsClosed() {
  return (
    <section className="card p-6" aria-labelledby="new-project-title">
      <h2 id="new-project-title" className="font-display text-xl font-bold">New project</h2>
      <div className="mt-4 flex gap-3 rounded-2xl bg-paper p-4 text-sm text-ink-soft">
        <Clock className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
        <p>
          <strong className="text-ink">Uploads open soon.</strong> We&apos;re finishing setting up video storage. Your account is
          ready, and you&apos;ll be able to upload here as soon as it&apos;s done.
        </p>
      </div>
    </section>
  );
}

function UploadForm({ defaultLanguage }: { defaultLanguage: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  function choose(f: File | undefined) {
    if (!f) return;
    setFile(f);
    setError(null);
    setTitle(f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
  }

  async function start(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!file) return;
    const form = new FormData(e.currentTarget);
    setError(null);
    setProgress(0);
    try {
      const id = await uploadVideo(
        file,
        { title, language: String(form.get("language")), kind: String(form.get("kind")) },
        (fraction, n) => {
          setProgress(fraction);
          if (n) setNote(n);
        },
      );
      router.push(`/projects/${id}`);
    } catch (err) {
      setProgress(null);
      setError(
        `${err instanceof Error ? err.message : "Upload failed."} Choose the same file again to carry on from where it stopped.`,
      );
    }
  }

  const uploading = progress !== null;

  return (
    <form onSubmit={start}>

      <label
        htmlFor="file-input"
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          choose(e.dataTransfer.files[0]);
        }}
        className={`group mt-5 flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition duration-300 focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/15 ${
          dragging ? "scale-[1.01] border-brand bg-brand-soft shadow-[0_0_0_6px_rgb(201_58_23/0.08)]" : "border-line bg-paper/60 hover:border-ink/30 hover:bg-paper"
        } ${uploading ? "pointer-events-none opacity-60" : ""}`}
      >
        <input
          ref={input}
          id="file-input"
          type="file"
          accept="video/*,.mkv,.mov,.mp4,.webm"
          className="sr-only"
          disabled={uploading}
          data-testid="file-input"
          onChange={(e) => choose(e.target.files?.[0])}
        />
        <span className={`grid size-12 place-items-center rounded-2xl bg-surface text-accent shadow-card transition-transform duration-300 group-hover:-translate-y-1 ${dragging ? "-translate-y-1 scale-110" : ""}`}>
          {file ? <FileVideo className="size-6" strokeWidth={1.75} aria-hidden /> : <UploadCloud className="size-6" strokeWidth={1.75} aria-hidden />}
        </span>
        {file ? (
          <span className="text-sm">
            <span className="font-semibold">{file.name}</span> <span className="text-ink-soft">· {formatSize(file.size)}</span>
            <span className="mt-1 block text-ink-soft">Choose another file</span>
          </span>
        ) : (
          <span className="text-sm text-ink-soft">
            <span className="font-semibold text-accent">Choose a video</span> or drag it here
            <span className="mt-1 block">MP4, MOV, MKV or WebM · up to 4 hours</span>
          </span>
        )}
      </label>

      {file && (
        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-3">
            <label className="label" htmlFor="title">Title</label>
            <input id="title" className="field" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={140} />
          </div>
          <VideoDetails defaultLanguage={defaultLanguage} />
        </div>
      )}

      {uploading && (
        <div className="mt-5">
          <div className="h-2.5 overflow-hidden rounded-full bg-paper ring-1 ring-line" role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <div className="h-full bg-brand transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
          <p className="mt-2 text-sm text-ink-soft">
            Uploading… {Math.round(progress * 100)}%{note ? ` · ${note}` : ""}. If your connection drops, choose the same
            file again and it will carry on.
          </p>
        </div>
      )}
      {error && <p role="alert" className="mt-4 rounded-xl bg-bad/10 px-3.5 py-2.5 text-sm text-bad">{error}</p>}

      {file && !uploading && (
        <button className="btn-primary mt-5 w-full sm:w-auto">Upload and find clips</button>
      )}
    </form>
  );
}
