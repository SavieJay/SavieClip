"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { CONTENT_TYPES, LANGUAGES } from "@/lib/options";
import { uploadVideo } from "@/lib/upload-client";

const formatSize = (bytes: number) =>
  bytes > 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`;

export function NewProject({ defaultLanguage }: { defaultLanguage: string }) {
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
    <form onSubmit={start} className="card p-6">
      <h2 className="font-display text-xl font-extrabold tracking-tight">New project</h2>
      <p className="mt-1 text-sm text-ink-soft">Upload a sermon, podcast, livestream or talk, up to 4 hours long.</p>

      <div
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
        onClick={() => !uploading && input.current?.click()}
        className={`mt-5 cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition ${
          dragging ? "border-brand bg-brand/5" : "border-line hover:border-ink/30"
        }`}
      >
        <input
          ref={input}
          type="file"
          accept="video/*,.mkv,.mov,.mp4,.webm"
          className="hidden"
          data-testid="file-input"
          onChange={(e) => choose(e.target.files?.[0])}
        />
        {file ? (
          <p className="text-sm">
            <span className="font-medium">{file.name}</span> <span className="text-ink-soft">· {formatSize(file.size)}</span>
          </p>
        ) : (
          <p className="text-sm text-ink-soft">
            <span className="font-medium text-ink">Choose a video</span> or drag it here
          </p>
        )}
      </div>

      {file && (
        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-3">
            <label className="label" htmlFor="title">Title</label>
            <input id="title" className="field" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={140} />
          </div>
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
        </div>
      )}

      {uploading && (
        <div className="mt-5">
          <div className="h-2 overflow-hidden rounded-full bg-paper ring-1 ring-line">
            <div className="h-full bg-brand transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
          <p className="mt-2 text-xs text-ink-soft">
            Uploading… {Math.round(progress * 100)}%{note ? ` · ${note}` : ""}. If your connection drops, choose the same
            file again and it will carry on.
          </p>
        </div>
      )}
      {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {file && !uploading && (
        <button className="btn-primary mt-5">Upload and find clips</button>
      )}
    </form>
  );
}
