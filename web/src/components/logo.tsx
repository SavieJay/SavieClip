import Link from "next/link";

export function Logo({ dark = false }: { dark?: boolean }) {
  return (
    <Link href="/" className={`flex items-center gap-2 font-display text-lg font-extrabold tracking-tight ${dark ? "text-white" : "text-ink"}`}>
      <span aria-hidden className="grid size-7 place-items-center rounded-lg bg-brand text-white">
        <svg viewBox="0 0 24 24" className="size-4" fill="currentColor">
          <path d="M8 5.5v13l10-6.5z" />
        </svg>
      </span>
      SavieClip
    </Link>
  );
}
