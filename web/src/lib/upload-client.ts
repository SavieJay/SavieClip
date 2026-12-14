"use client";

/*
 * Resumable upload. The file goes up in 8 MB parts, three at a time, each retried on failure.
 * If the tab closes or the connection drops, choosing the same file again carries on from the
 * parts already stored instead of starting over, which matters on mobile data.
 */

type Meta = { title: string; language: string; kind: string };
type Part = { partNumber: number; etag: string };

const CONCURRENCY = 3;
const RETRIES = 5;

const resumeKey = (f: File) => `savieclip:upload:${f.name}:${f.size}:${f.lastModified}`;

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data as T;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function uploadVideo(
  file: File,
  meta: Meta,
  onProgress: (fraction: number, note?: string) => void,
): Promise<string> {
  let projectId = localStorage.getItem(resumeKey(file));
  let partSize = 0;
  const done = new Map<number, string>();

  if (projectId) {
    try {
      const state = await api<{ partSize: number; parts: { partNumber: number; etag: string }[] }>(
        `/api/projects/${projectId}/upload`,
      );
      partSize = state.partSize;
      for (const p of state.parts) done.set(p.partNumber, p.etag);
      if (done.size) onProgress(0, "Picking up where the last upload stopped");
    } catch {
      projectId = null;
    }
  }
  if (!projectId) {
    const created = await api<{ projectId: string; partSize: number }>("/api/projects", {
      method: "POST",
      body: JSON.stringify({ ...meta, filename: file.name, size: file.size, contentType: file.type || "video/mp4" }),
    });
    projectId = created.projectId;
    partSize = created.partSize;
    localStorage.setItem(resumeKey(file), projectId);
  }

  const total = Math.ceil(file.size / partSize);
  const sizeOf = (n: number) => Math.min(partSize, file.size - (n - 1) * partSize);
  const loaded = new Map<number, number>();
  for (const n of done.keys()) loaded.set(n, sizeOf(n));
  const report = () => onProgress([...loaded.values()].reduce((a, b) => a + b, 0) / file.size);
  report();

  const queue = Array.from({ length: total }, (_, i) => i + 1).filter((n) => !done.has(n));
  let urls: Record<number, string> = {};

  async function urlFor(n: number): Promise<string> {
    if (!urls[n]) {
      // Ask for links in small batches; they expire, so don't fetch them all up front.
      const batch = [n, ...queue.slice(0, 9)];
      const res = await api<{ urls: Record<number, string> }>(`/api/projects/${projectId}/upload`, {
        method: "POST",
        body: JSON.stringify({ partNumbers: batch }),
      });
      urls = { ...urls, ...res.urls };
    }
    return urls[n];
  }

  async function sendPart(n: number) {
    const blob = file.slice((n - 1) * partSize, (n - 1) * partSize + sizeOf(n));
    for (let attempt = 0; ; attempt++) {
      try {
        const etag = await put(await urlFor(n), blob, (sent) => {
          loaded.set(n, sent);
          report();
        });
        done.set(n, etag);
        loaded.set(n, blob.size);
        report();
        return;
      } catch (err) {
        loaded.set(n, 0);
        delete urls[n];
        if (attempt + 1 >= RETRIES) throw err;
        onProgress([...loaded.values()].reduce((a, b) => a + b, 0) / file.size, "Connection hiccup, retrying…");
        await sleep(1000 * 2 ** attempt);
      }
    }
  }

  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      for (let n = queue.shift(); n !== undefined; n = queue.shift()) await sendPart(n);
    }),
  );

  const parts: Part[] = [...done.entries()].map(([partNumber, etag]) => ({ partNumber, etag }));
  await api(`/api/projects/${projectId}/upload/complete`, { method: "POST", body: JSON.stringify({ parts }) });
  localStorage.removeItem(resumeKey(file));
  return projectId;
}

/**
 * PUT with upload progress (fetch can't report upload progress, XHR can). Resolves to the part's ETag, or ""
 * when the bucket's CORS rules hide it: the server reads the stored parts' ETags itself when finishing.
 */
function put(url: string, blob: Blob, onSent: (bytes: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.upload.onprogress = (e) => onSent(e.loaded);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.getResponseHeader("ETag") ?? "");
      else reject(new Error(`Upload part failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error("Network error"));
    xhr.send(blob);
  });
}
