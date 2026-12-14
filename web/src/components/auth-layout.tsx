import { Check } from "lucide-react";
import { Logo } from "./logo";

/** Sign-up and log-in: the form on the left, what you get on the right (desktop only). */
export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid flex-1 lg:grid-cols-2">
      <div className="flex flex-col px-5 py-6 sm:px-10">
        <Logo />
        <div className="flex flex-1 items-center justify-center py-10">{children}</div>
      </div>
      <aside className="relative hidden overflow-hidden bg-ink p-12 text-white lg:flex lg:flex-col lg:justify-end">
        <div aria-hidden className="absolute -right-24 -top-24 size-96 rounded-full bg-flame" />
        <div aria-hidden className="absolute right-40 top-56 size-24 rounded-full bg-glow" />
        <div className="relative max-w-md">
          <p className="font-display text-4xl font-extrabold leading-tight tracking-tight">One long video in. A week of clips out.</p>
          <ul className="mt-8 space-y-3 text-white/85">
            {[
              "15 export minutes free, no card",
              "See why every clip was picked",
              "Failed exports refund themselves",
              "Cancel in one click, keep your minutes",
            ].map((t) => (
              <li key={t} className="flex gap-3">
                <Check className="mt-0.5 size-5 shrink-0 text-glow" aria-hidden /> {t}
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </main>
  );
}
