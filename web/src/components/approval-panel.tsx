"use client";

import { CheckCircle2, Clock, Copy, MessageCircle, MessageSquareWarning, ShieldCheck } from "lucide-react";
import { useState } from "react";
import type { ClipView } from "@/lib/project-view";

/** Send a clip to whoever approves posts, and see their answer. */
export function ApprovalPanel({
  approval,
  required,
  approverName,
  title,
  ready,
  onAsk,
}: {
  approval: ClipView["approval"];
  required: boolean;
  approverName: string;
  title: string;
  ready: boolean;
  onAsk: () => Promise<string | null>;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  if (!required && approval.state === "none") return null;

  const who = approverName || "your reviewer";
  const ask = async () => {
    setBusy(true);
    setUrl(await onAsk());
    setBusy(false);
  };
  const copy = async () => {
    if (!url) return;
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };
  const message = url ? `Please review this clip before it's posted: “${title}”\n${url}` : "";

  const status = {
    none: { tone: "bg-paper text-ink-soft", Icon: ShieldCheck, text: "Needs approval before posting" },
    pending: { tone: "bg-violet-soft text-violet", Icon: Clock, text: `Waiting for ${who}` },
    approved: { tone: "bg-ok/10 text-ok", Icon: CheckCircle2, text: `Approved${approval.by ? ` by ${approval.by}` : ""}` },
    changes_requested: {
      tone: "bg-warn/10 text-warn",
      Icon: MessageSquareWarning,
      text: `${approval.by ?? "Your reviewer"} asked for changes`,
    },
    changed: { tone: "bg-warn/10 text-warn", Icon: MessageSquareWarning, text: "Edited since it was sent: needs a new look" },
  }[approval.state];

  return (
    <div className={`mb-3 rounded-2xl p-3.5 text-sm ${status.tone}`} data-testid="approval">
      <p className="flex items-center gap-2 font-semibold">
        <status.Icon className="size-4 shrink-0" aria-hidden /> {status.text}
      </p>
      {approval.note && approval.state !== "changed" && <p className="mt-1 text-ink">“{approval.note}”</p>}
      {approval.state !== "approved" && (
        <div className="mt-2.5">
          {url ? (
            <div className="space-y-2">
              <p className="break-all rounded-xl bg-white px-3 py-2 text-xs text-ink ring-1 ring-line" data-testid="approval-link">{url}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-secondary btn-sm" onClick={copy}>
                  <Copy className="size-4" aria-hidden /> {copied ? "Copied" : "Copy link"}
                </button>
                <a className="btn-secondary btn-sm" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">
                  <MessageCircle className="size-4" aria-hidden /> Send on WhatsApp
                </a>
              </div>
            </div>
          ) : (
            <button type="button" className="btn-secondary btn-sm" disabled={busy || !ready} onClick={ask}>
              {approval.state === "none" ? `Send to ${who}` : approval.state === "pending" ? "Get the link again" : "Send again"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
