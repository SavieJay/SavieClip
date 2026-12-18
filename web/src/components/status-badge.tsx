import { AlertCircle, CheckCircle2, Clock, Loader2 } from "lucide-react";

const LABELS: Record<string, [string, string, typeof Clock]> = {
  uploading: ["Uploading", "bg-paper text-ink-soft ring-line", Loader2],
  queued: ["Waiting", "bg-paper text-ink-soft ring-line", Clock],
  importing: ["Copying video", "bg-paper text-ink-soft ring-line", Loader2],
  transcribing: ["Transcribing", "bg-warn/10 text-warn ring-warn/20", Loader2],
  picking: ["Finding clips", "bg-violet-soft text-violet ring-violet/20", Loader2],
  ready: ["Ready", "bg-ok/10 text-ok ring-ok/20", CheckCircle2],
  failed: ["Failed", "bg-bad/10 text-bad ring-bad/20", AlertCircle],
};

/** Status shown with an icon and a word, never by colour alone. */
export function StatusBadge({ status }: { status: string }) {
  const [label, cls, Icon] = LABELS[status] ?? [status, "bg-paper text-ink-soft ring-line", Clock];
  const spinning = Icon === Loader2;
  return (
    <span className={`chip shrink-0 ring-1 ${cls}`}>
      <Icon className={`size-3.5 ${spinning ? "animate-spin motion-reduce:animate-none" : ""}`} aria-hidden />
      <span className={spinning ? "sheen" : undefined}>{label}</span>
    </span>
  );
}
