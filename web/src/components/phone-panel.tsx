"use client";

import { Check, Copy, MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";

/** A QR code (and link) that opens the video and caption on a phone, without signing in. */
export function PhonePanel({ exportId, postId }: { exportId: string; postId?: string }) {
  const [data, setData] = useState<{ url: string; qr: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    fetch(`/api/exports/${exportId}/phone${postId ? `?post=${postId}` : ""}`, { method: "POST" })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? "Couldn't make a link.");
        if (live) setData(body);
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [exportId, postId]);

  if (error) return <p role="alert" className="text-sm text-bad">{error}</p>;
  if (!data) return <p className="text-sm text-ink-soft">Making a link…</p>;
  return (
    <div className="flex flex-col items-center gap-3 text-center sm:flex-row sm:items-start sm:text-left">
      {/* The SVG comes from our own server (qrcode package), not from user input. */}
      <div className="size-40 shrink-0 rounded-2xl bg-white p-2 shadow-card ring-1 ring-line" dangerouslySetInnerHTML={{ __html: data.qr }} aria-label="QR code" />
      <div className="space-y-2 text-sm">
        <p className="text-ink-soft">
          Scan with your phone camera to save the video and copy the caption, then post it anywhere: WhatsApp Status, a platform
          that isn&apos;t connected, or one that&apos;s down. The link works for 7 days.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-ghost btn-sm"
            onClick={async () => {
              await navigator.clipboard.writeText(data.url);
              setCopied(true);
            }}
          >
            {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
            {copied ? "Link copied" : "Copy link"}
          </button>
          <a className="btn-ghost btn-sm" href={`https://wa.me/?text=${encodeURIComponent(data.url)}`} target="_blank" rel="noreferrer">
            <MessageCircle className="size-4" aria-hidden /> Send link via WhatsApp
          </a>
        </div>
      </div>
    </div>
  );
}
