import Link from "next/link";

export function Logo({ dark = false, href = "/" }: { dark?: boolean; href?: string }) {
  return (
    <Link
      href={href}
      className={`flex min-h-11 items-center gap-2 font-display text-xl font-bold tracking-tight ${dark ? "text-white" : "text-ink"}`}
      aria-label="SavieClip home"
    >
      <span aria-hidden className="relative grid size-8 place-items-center rounded-[10px] bg-flame text-white">
        <svg viewBox="0 0 24 24" className="size-4" fill="currentColor">
          <path d="M8 5.5v13l10-6.5z" />
        </svg>
        <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-glow ring-2 ring-surface" />
      </span>
      SavieClip
    </Link>
  );
}
