import Link from "next/link";
import { Logo } from "@/components/logo";

const PROMISES = [
  {
    title: "Every clip tells you why",
    body: "No mystery scores. Each pick shows its hook, its payoff and the reason it works, so you decide what's worth posting.",
  },
  {
    title: "Never cut mid-sentence",
    body: "Clips start and end on whole sentences. Need more context? Add the sentence before or after in one tap.",
  },
  {
    title: "Pay only for what you export",
    body: "Finding and previewing clips is free. Exports use allowance, and if an export fails you get it back automatically.",
  },
  {
    title: "Built for long sermons",
    body: "Upload up to four hours. Clips that might change meaning out of context are flagged before anyone posts them.",
  },
  {
    title: "Captions that know your words",
    body: "Teach it your pastor's name, your church, your slang once. Works with English, Pidgin, Yoruba, Igbo and Hausa.",
  },
  {
    title: "Naira or dollars",
    body: "Pay in naira by card, bank transfer or USSD, or in dollars by card. Cancel in one click, any time.",
  },
];

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <section className="bg-ink text-white">
        <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <Logo dark />
          <nav className="flex items-center gap-5 text-sm">
            <Link href="/pricing" className="text-white/70 hover:text-white">Pricing</Link>
            <Link href="/login" className="text-white/70 hover:text-white">Log in</Link>
            <Link href="/signup" className="btn-primary">Start free</Link>
          </nav>
        </header>
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-24 pt-16 md:grid-cols-[1.2fr_1fr]">
          <div>
            <p className="mb-5 inline-block rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white/80">
              For churches, podcasters and creators
            </p>
            <h1 className="font-display text-5xl font-extrabold leading-[1.05] tracking-tight md:text-6xl">
              One long video in.
              <br />
              <span className="text-glow">A week of clips</span> out.
            </h1>
            <p className="mt-6 max-w-xl text-lg text-white/70">
              Upload a sermon, podcast or livestream. SavieClip finds the moments worth sharing, cuts them on whole
              sentences and adds word-by-word captions. You see why each clip was picked before you spend a thing.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup" className="btn-primary px-6 py-3 text-base">
                Make your first clips free
              </Link>
              <Link href="/pricing" className="btn border border-white/20 px-6 py-3 text-base text-white hover:border-white/50">
                See pricing
              </Link>
            </div>
            <p className="mt-4 text-sm text-white/50">15 export minutes free. No card needed.</p>
          </div>
          <HeroMock />
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-20">
        <h2 className="max-w-2xl font-display text-3xl font-extrabold tracking-tight md:text-4xl">
          We read the complaints about clipping tools. Then we fixed them.
        </h2>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {PROMISES.map((p) => (
            <div key={p.title} className="card p-6">
              <h3 className="font-semibold">{p.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">{p.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-line bg-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-20 md:grid-cols-3">
          {[
            ["1", "Upload", "Drop in a video up to four hours long. Weak connection? The upload picks up where it stopped."],
            ["2", "Review", "Watch light previews, read why each was picked, and trim by whole sentences."],
            ["3", "Export", "Choose vertical, square or wide, pick a caption style, and download in full HD."],
          ].map(([n, t, b]) => (
            <div key={n}>
              <div className="grid size-9 place-items-center rounded-full bg-brand font-display font-extrabold text-white">{n}</div>
              <h3 className="mt-4 text-lg font-semibold">{t}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">{b}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-ink-soft">
          <Logo />
          <p>Made in Nigeria for creators everywhere.</p>
        </div>
      </footer>
    </div>
  );
}

function HeroMock() {
  return (
    <div className="relative mx-auto w-full max-w-sm">
      <div className="rounded-3xl bg-white p-4 text-ink shadow-2xl shadow-black/40">
        <div className="relative aspect-[9/12] overflow-hidden rounded-2xl bg-gradient-to-br from-[#2b2440] via-[#3d2a3a] to-[#5a2f26]">
          <div className="absolute inset-x-0 bottom-10 px-6 text-center font-display text-2xl font-extrabold uppercase leading-tight text-white [text-shadow:0_2px_0_#000,0_0_8px_#000]">
            tired is not the <span className="text-glow">same</span> as finished
          </div>
          <span className="absolute left-3 top-3 rounded-full bg-black/50 px-2 py-0.5 text-xs text-white">0:42</span>
        </div>
        <div className="mt-4 space-y-2 text-sm">
          <p className="font-semibold">Tired is not the same as finished</p>
          <p className="text-ink-soft">
            <span className="font-medium text-ink">Hook:</span> names a feeling most of the room shares.
          </p>
          <p className="text-ink-soft">
            <span className="font-medium text-ink">Payoff:</span> a clear call to keep going one more season.
          </p>
        </div>
      </div>
    </div>
  );
}
