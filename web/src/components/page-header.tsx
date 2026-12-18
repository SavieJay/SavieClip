import type { ReactNode } from "react";

/** The title block every signed-in page starts with. */
export function PageHeader({ title, intro, actions }: { title: string; intro?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="relative flex flex-wrap items-end justify-between gap-4">
      <div aria-hidden className="pointer-events-none absolute -left-10 -top-14 -z-10 h-40 w-96 max-w-full opacity-30">
        <div className="aurora-a absolute left-0 top-0 size-40 rounded-full bg-flame/50 blur-[80px]" />
        <div className="aurora-b absolute left-32 top-4 size-36 rounded-full bg-glow/50 blur-[80px]" />
      </div>
      <div className="min-w-0 max-w-2xl">
        <h1 className="blur-rise font-display text-3xl font-extrabold tracking-tight md:text-4xl">{title}</h1>
        {intro && <p className="blur-rise mt-2 text-base leading-relaxed text-ink-soft [animation-delay:100ms]">{intro}</p>}
      </div>
      {actions && <div className="blur-rise flex flex-wrap gap-2 [animation-delay:180ms]">{actions}</div>}
    </div>
  );
}

/** A friendly empty state with an icon. */
export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-12 text-center">
      <span className="float grid size-12 place-items-center rounded-2xl bg-brand-soft text-accent" aria-hidden>{icon}</span>
      <p className="mt-4 font-display text-lg font-bold">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-ink-soft">{children}</div>}
    </div>
  );
}
