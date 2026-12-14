const LABELS: Record<string, [string, string]> = {
  uploading: ["Uploading", "bg-paper text-ink-soft"],
  queued: ["Waiting", "bg-paper text-ink-soft"],
  transcribing: ["Transcribing", "bg-amber-50 text-warn"],
  picking: ["Finding clips", "bg-amber-50 text-warn"],
  ready: ["Ready", "bg-emerald-50 text-ok"],
  failed: ["Failed", "bg-red-50 text-red-700"],
};

export function StatusBadge({ status }: { status: string }) {
  const [label, cls] = LABELS[status] ?? [status, "bg-paper text-ink-soft"];
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${cls}`}>{label}</span>;
}
