"use client";

import { useState, useSyncExternalStore } from "react";

/**
 * On a phone, "Share video" hands the file itself to the share sheet, so it can go straight to
 * WhatsApp Status, Instagram Stories or anywhere else, without saving it first.
 */
const noop = () => () => {};

function sharesFiles(name: string) {
  try {
    const probe = new File([new Blob([""], { type: "video/mp4" })], name, { type: "video/mp4" });
    return typeof navigator.canShare === "function" && navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export function PhoneShare({ videoUrl, downloadUrl, fileName, caption }: { videoUrl: string; downloadUrl: string; fileName: string; caption: string }) {
  const canShareFiles = useSyncExternalStore(noop, () => sharesFiles(fileName), () => false);
  const [state, setState] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function share() {
    try {
      setState("Preparing the video…");
      const blob = await (await fetch(videoUrl)).blob();
      const file = new File([blob], fileName, { type: "video/mp4" });
      // Copy first: most apps drop the text that comes with a shared file.
      await navigator.clipboard.writeText(caption).catch(() => {});
      await navigator.share({ files: [file], text: caption });
      setState("Caption copied: paste it into the post.");
    } catch (e) {
      setState(e instanceof DOMException && e.name === "AbortError" ? null : "Sharing didn't work here. Save the video instead.");
    }
  }

  return (
    <div className="mt-5 space-y-4">
      <div className="grid gap-2">
        {canShareFiles && (
          <button type="button" className="btn-primary w-full" onClick={share}>
            Share video (WhatsApp, Instagram…)
          </button>
        )}
        <a href={downloadUrl} className={`${canShareFiles ? "btn-ghost" : "btn-primary"} w-full text-center`}>Save video</a>
      </div>
      {state && <p className="text-center text-sm text-ink-soft">{state}</p>}
      <div className="card p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold">Caption</h2>
          <button
            type="button"
            className="btn-ghost btn-sm"
            onClick={async () => {
              await navigator.clipboard.writeText(caption);
              setCopied(true);
            }}
          >
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
        <p className="mt-2 whitespace-pre-line text-base leading-relaxed">{caption}</p>
      </div>
      <a className="flex min-h-11 items-center justify-center text-sm font-semibold text-accent hover:underline" href={`https://wa.me/?text=${encodeURIComponent(caption)}`}>
        Send the caption on WhatsApp
      </a>
    </div>
  );
}
