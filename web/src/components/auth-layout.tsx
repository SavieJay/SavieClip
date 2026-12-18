import { CalendarCheck, Check, Sparkles } from "lucide-react";
import { Logo } from "./logo";

const CAPTION = ["One", "long", "video", "in.", "A", "week", "of", "clips", "out."];

/** Sign-up and log-in: the form on the left, a live showcase on the right (desktop only). */
export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid flex-1 lg:grid-cols-2">
      <div className="relative flex flex-col overflow-hidden px-5 py-6 sm:px-10">
        <div aria-hidden className="pointer-events-none absolute inset-0 opacity-20">
          <div className="aurora-a absolute -left-24 top-1/4 size-80 rounded-full bg-flame/40 blur-[100px]" />
          <div className="aurora-b absolute -right-10 bottom-10 size-72 rounded-full bg-glow/40 blur-[100px]" />
        </div>
        <div className="relative">
          <Logo />
        </div>
        <div className="relative flex flex-1 items-center justify-center py-10">{children}</div>
      </div>

      <aside className="relative hidden overflow-hidden bg-ink p-12 text-white lg:flex lg:flex-col">
        <div aria-hidden className="aurora-a pointer-events-none absolute -right-24 -top-24 size-[32rem] rounded-full bg-flame/25 blur-[80px]" />
        <div aria-hidden className="aurora-b pointer-events-none absolute right-40 top-1/4 size-80 rounded-full bg-glow/15 blur-[60px]" />

        <div aria-hidden className="relative flex flex-1 items-center justify-center pb-10">
          <div className="blur-rise relative [animation-delay:150ms]">
            <div className="float">
              <div className="relative flex h-[440px] w-60 flex-col justify-end overflow-hidden rounded-[2.5rem] border-[10px] border-stage bg-gradient-to-b from-[#3a3348] via-[#2b2335] to-[#4a2a22] p-5 shadow-lift ring-1 ring-white/10">
                <div className="absolute left-1/2 top-[18%] size-24 -translate-x-1/2 rounded-full bg-gradient-to-b from-[#c99a7a] to-[#8a5a44] opacity-90" />
                <div className="absolute left-1/2 top-[38%] h-36 w-40 -translate-x-1/2 rounded-t-[70px] bg-gradient-to-b from-[#2d2d3a] to-[#1c1c24]" />
                <p className="karaoke relative text-center font-display text-2xl font-extrabold uppercase leading-tight [text-shadow:0_2px_0_#000]">
                  {CAPTION.map((w, i) => (
                    <span key={w + i} style={{ animationDelay: `${i * 0.38}s` }}>
                      {w}{" "}
                    </span>
                  ))}
                </p>
              </div>
            </div>
            <span className="glass-dark float-slow absolute -left-20 top-[28%] flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium">
              <CalendarCheck className="size-4 text-glow" /> Posted · Sun 6:00 PM
            </span>
            <span className="glass-dark float absolute -right-16 top-[62%] flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium">
              <Sparkles className="size-4 text-violet-soft" /> Why this clip
            </span>
          </div>
        </div>

        <div className="blur-rise relative max-w-md [animation-delay:250ms]">
          <p className="font-display text-4xl font-extrabold leading-tight tracking-tight">One long video in. A week of clips out.</p>
          <ul className="mt-8 space-y-3 text-white/85">
            {[
              "15 export minutes free, no card",
              "See why every clip was picked",
              "Failed exports refund themselves",
              "Cancel in one click, keep your minutes",
            ].map((t, i) => (
              <li key={t} className="flex gap-3 [animation:none]">
                <Check className="pop-in mt-0.5 size-5 shrink-0 text-glow" style={{ animationDelay: `${600 + i * 150}ms` }} aria-hidden /> {t}
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </main>
  );
}
