import {
  ArrowRight,
  BellRing,
  Captions,
  Check,
  Church,
  Mic,
  QrCode,
  Quote,
  ScanFace,
  Scissors,
  Sparkles,
  Upload,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/logo";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-30 border-b border-line/60 bg-white/70 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <Logo />
          <nav aria-label="Main" className="flex items-center gap-1 sm:gap-2">
            <Link href="/pricing" className="hidden min-h-11 items-center rounded-full px-4 text-sm font-medium text-ink-soft hover:text-ink sm:flex">
              Pricing
            </Link>
            <Link href="/login" className="flex min-h-11 items-center rounded-full px-4 text-sm font-medium text-ink-soft hover:text-ink">
              Log in
            </Link>
            <Link href="/signup" className="btn-primary">Start free</Link>
          </nav>
        </div>
      </header>

      <main>
        <Hero />
        <Marquee />
        <Bento />
        <Audiences />
        <Steps />
        <FinalCta />
      </main>

      <footer className="border-t border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Logo />
            <p className="mt-2 text-sm text-ink-soft">Made in Nigeria for creators everywhere.</p>
          </div>
          <nav aria-label="Footer" className="flex gap-6 text-sm font-medium text-ink-soft">
            <Link href="/pricing" className="inline-flex min-h-11 items-center hover:text-ink">Pricing</Link>
            <Link href="/login" className="inline-flex min-h-11 items-center hover:text-ink">Log in</Link>
            <Link href="/signup" className="inline-flex min-h-11 items-center hover:text-ink">Sign up</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

function Hero() {
  const words = ["One", "long", "video", "in."];
  return (
    <section className="relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-30">
        <div className="aurora-a absolute size-96 -translate-x-1/4 rounded-full bg-flame/40 mix-blend-multiply blur-[100px]" />
        <div className="aurora-b absolute size-[400px] translate-x-1/4 rounded-full bg-glow/40 mix-blend-multiply blur-[100px]" />
      </div>
      <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-5 pb-16 pt-12 md:grid-cols-[1.15fr_1fr] md:pt-20">
        <div>
          <p className="chip blur-rise bg-white text-ink-soft ring-1 ring-line">
            <Church className="size-3.5 text-brand" aria-hidden /> For churches, podcasters and creators
          </p>
          <h1 className="mt-6 text-balance font-display text-5xl font-extrabold leading-[1.02] tracking-tight md:text-7xl">
            {words.map((w, i) => (
              <span key={w} className="blur-rise inline-block" style={{ animationDelay: `${100 + i * 50}ms` }}>
                {w}&nbsp;
              </span>
            ))}
            <span className="blur-rise relative inline-block whitespace-nowrap text-brand [animation-delay:300ms]">
              A week of clips
              <Underline />
            </span>{" "}
            <span className="blur-rise inline-block [animation-delay:350ms]">out.</span>
          </h1>
          <p className="blur-rise mt-6 max-w-xl text-lg text-ink-soft [animation-delay:450ms]">
            Upload a sermon, podcast or livestream. SavieClip finds the moments worth sharing, cuts them on whole sentences, adds
            word-by-word captions and posts them on schedule. You see why each clip was picked before you spend a thing.
          </p>
          <div className="blur-rise mt-8 flex flex-col gap-3 [animation-delay:550ms] sm:flex-row">
            <Link href="/signup" className="btn-primary px-7 text-base">
              Make your first clips free <ArrowRight className="size-4" aria-hidden />
            </Link>
            <Link href="/pricing" className="btn-ghost px-7 text-base">See pricing</Link>
          </div>
          <ul className="blur-rise mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-soft [animation-delay:650ms]">
            {["15 export minutes free", "No card needed", "Pay in naira or dollars"].map((t) => (
              <li key={t} className="flex items-center gap-1.5">
                <Check className="size-4 text-ok" aria-hidden /> {t}
              </li>
            ))}
          </ul>
        </div>
        <PhoneMock />
      </div>
    </section>
  );
}

function Underline() {
  return (
    <svg aria-hidden viewBox="0 0 300 12" preserveAspectRatio="none" className="draw absolute -bottom-2 left-0 h-3 w-full text-glow">
      <path d="M2 9c60-6 150-8 296-4" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

function Marquee() {
  const words = ["Churches", "Podcasters", "Pastors", "Creators", "Ministries", "Coaches"];
  const row = (hidden: boolean) => (
    <ul aria-hidden={hidden || undefined} className="flex w-1/2 items-center justify-around font-display text-lg font-semibold uppercase tracking-widest text-ink-soft/70">
      {words.map((w) => (
        <li key={w} className="flex items-center gap-6 [animation:none]">
          {w} <span aria-hidden className="size-1.5 rounded-full bg-flame" />
        </li>
      ))}
    </ul>
  );
  return (
    <div className="overflow-hidden border-y border-line bg-white/50 py-4 backdrop-blur-sm">
      <div className="marquee-track flex w-[200%]">
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
}

function PhoneMock() {
  const caption = ["tired", "is", "not", "the", "same", "as", "finished"];
  return (
    <div className="blur-rise relative mx-auto mt-6 w-full max-w-[280px] [animation-delay:200ms] sm:max-w-[340px] md:mt-0">
      <div className="float">
        <div aria-hidden className="absolute -inset-6 -z-10 rotate-3 rounded-[48px] bg-flame" />
        <div aria-hidden className="absolute -inset-6 -z-10 -rotate-2 rounded-[48px] bg-ink/90" />
        <div className="rounded-[36px] bg-stage p-3 shadow-lift">
          <div className="relative aspect-[9/16] overflow-hidden rounded-[28px] bg-gradient-to-b from-[#3a3348] via-[#2b2335] to-[#4a2a22]">
            <div className="absolute left-1/2 top-[22%] size-28 -translate-x-1/2 rounded-full bg-gradient-to-b from-[#c99a7a] to-[#8a5a44] opacity-90" />
            <div className="absolute left-1/2 top-[40%] h-40 w-48 -translate-x-1/2 rounded-t-[80px] bg-gradient-to-b from-[#2d2d3a] to-[#1c1c24]" />
            <span className="chip absolute left-3 top-3 bg-black/50 text-white backdrop-blur-sm">0:42</span>
            <span className="chip absolute right-3 top-3 bg-white/90 text-ink">GRACE CHAPEL</span>
            <p className="karaoke absolute inset-x-4 bottom-16 text-center font-display text-[26px] font-extrabold uppercase leading-tight text-white [text-shadow:0_2px_0_#000,0_0_10px_#000]">
              {caption.map((w, i) => (
                <span key={w} className={w === "same" ? "text-glow" : undefined} style={{ animationDelay: `${i * 0.45}s` }}>
                  {w}{" "}
                </span>
              ))}
            </p>
          </div>
        </div>
      </div>
      <div className="glass float-slow absolute -left-12 top-16 hidden w-56 rounded-2xl p-3 sm:block">
        <p className="chip bg-violet-soft text-violet">
          <Sparkles className="size-3" aria-hidden /> Why this clip
        </p>
        <p className="mt-2 text-sm leading-snug">
          <strong>Hook:</strong> names a feeling most of the room shares.
        </p>
      </div>
      <div className="glass float absolute -right-10 bottom-6 hidden items-center gap-2 rounded-2xl px-3 py-2.5 sm:flex">
        <span className="grid size-8 place-items-center rounded-full bg-ok/10 text-ok">
          <Check className="size-4" aria-hidden />
        </span>
        <span className="text-sm">
          <strong className="block leading-tight">Posted</strong>
          <span className="text-ink-soft">Sun 6:00 PM</span>
        </span>
      </div>
    </div>
  );
}

function Tile({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return <div className={`tile flex flex-col p-6 ${className}`}>{children}</div>;
}

function TileText({ icon: Icon, title, body, tone = "brand" }: { icon: typeof Sparkles; title: string; body: string; tone?: "brand" | "violet" | "ok" }) {
  const tones = { brand: "bg-brand-soft text-brand", violet: "bg-violet-soft text-violet", ok: "bg-ok/10 text-ok" };
  return (
    <>
      <span className={`grid size-10 place-items-center rounded-xl ${tones[tone]}`}>
        <Icon className="size-5" strokeWidth={1.75} aria-hidden />
      </span>
      <h3 className="mt-4 font-display text-xl font-bold tracking-tight">{title}</h3>
      <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{body}</p>
    </>
  );
}

function Bento() {
  return (
    <section aria-labelledby="fixes" className="mx-auto max-w-6xl px-5 py-20">
      <p className="eyebrow">Why SavieClip</p>
      <h2 id="fixes" className="mt-3 max-w-2xl text-balance font-display text-4xl font-extrabold tracking-tight md:text-5xl">
        We read the complaints about clipping tools. Then we fixed them.
      </h2>

      <div className="mt-12 grid gap-4 sm:grid-cols-2 md:grid-cols-4">
        <Tile className="sm:col-span-2 md:row-span-2">
          <TileText
            icon={Sparkles}
            tone="violet"
            title="Every clip tells you why"
            body="No mystery scores. Each pick shows its hook, its payoff and the reason it works, and warns you when a line could change meaning out of context."
          />
          <div className="mt-6 flex-1 rounded-2xl bg-paper p-4 ring-1 ring-line">
            <div className="flex items-center justify-between">
              <p className="font-semibold">Why do so many give up right before?</p>
              <span className="chip bg-white text-ink-soft ring-1 ring-line">0:45</span>
            </div>
            <dl className="mt-3 space-y-2 text-sm">
              <div><dt className="inline font-semibold">Hook: </dt><dd className="inline text-ink-soft">opens with a question everyone has asked.</dd></div>
              <div><dt className="inline font-semibold">Payoff: </dt><dd className="inline text-ink-soft">one clip, forty seconds, two hundred thousand people.</dd></div>
              <div><dt className="inline font-semibold">Why: </dt><dd className="inline text-ink-soft">a clear story with a takeaway at the end.</dd></div>
            </dl>
            <p className="mt-4 flex gap-2 rounded-xl bg-warn/10 px-3 py-2.5 text-sm text-warn">
              <span className="font-semibold">Context check:</span> starts mid-thought. Add the sentence before?
            </p>
          </div>
        </Tile>

        <Tile className="sm:col-span-2">
          <TileText icon={Scissors} title="Never cut mid-sentence" body="Clips start and end on whole sentences. Need more? Add the sentence before or after in one tap." />
          <div className="mt-5 flex flex-wrap gap-2 text-sm" aria-hidden>
            <span className="rounded-full bg-paper px-3 py-1.5 text-ink-soft line-through decoration-ink-soft/40">…and that is why</span>
            <span className="rounded-full bg-ink px-3 py-1.5 text-white">Tired is not the same as finished.</span>
            <span className="rounded-full border border-dashed border-ink-soft/40 px-3 py-1.5 text-ink-soft">+ sentence after</span>
          </div>
        </Tile>

        <Tile>
          <TileText icon={Wallet} tone="ok" title="Pay for exports only" body="Finding and previewing is free. A failed export refunds itself." />
        </Tile>

        <Tile>
          <TileText icon={Captions} title="Your words, spelled right" body="Teach it Adéyemi, your church and your slang once. Every caption remembers." />
        </Tile>

        <Tile className="sm:col-span-2">
          <TileText
            icon={BellRing}
            title="Posting that warns you first"
            body="Schedule to YouTube, TikTok, Instagram, Facebook and X. We check every connection and tell you before a sign-in runs out, not after a post fails."
          />
        </Tile>

        <Tile>
          <TileText icon={ScanFace} tone="violet" title="Follows the speaker" body="Face tracking keeps the pastor or guest in frame, or splits the screen for two." />
        </Tile>

        <Tile>
          <TileText icon={QrCode} title="Send to your phone" body="Scan a code to share straight to WhatsApp Status or anywhere we can't post." />
        </Tile>
      </div>
    </section>
  );
}

function Audiences() {
  const groups = [
    {
      icon: Church,
      title: "Church media teams",
      points: ["Upload the whole service, up to four hours", "Spot clips that need context before posting", "Pay in naira by card, transfer or USSD"],
    },
    {
      icon: Mic,
      title: "Podcasters and creators",
      points: ["Split screen for two-person conversations", "Brand kit: fonts, colours, logo, end card", "A week of posts scheduled from one upload"],
    },
  ];
  return (
    <section aria-labelledby="who" className="bg-ink text-white">
      <div className="mx-auto max-w-6xl px-5 py-20">
        <h2 id="who" className="max-w-xl font-display text-4xl font-extrabold tracking-tight">Made for the people who post every week</h2>
        <div className="mt-10 grid gap-4 md:grid-cols-2">
          {groups.map((g) => (
            <div key={g.title} className="rounded-3xl bg-white/[0.06] p-7 ring-1 ring-white/10">
              <g.icon className="size-7 text-glow" strokeWidth={1.75} aria-hidden />
              <h3 className="mt-4 font-display text-2xl font-bold">{g.title}</h3>
              <ul className="mt-4 space-y-2.5">
                {g.points.map((p) => (
                  <li key={p} className="flex gap-2.5 text-white/80">
                    <Check className="mt-0.5 size-5 shrink-0 text-glow" aria-hidden /> {p}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className="mt-10 flex max-w-3xl gap-4 text-lg text-white/80">
          <Quote className="size-8 shrink-0 text-flame" aria-hidden />
          The most common complaints about clipping tools: speakers cut off mid-sentence, credits charged for failed exports,
          posts that fail without a word. SavieClip was built around fixing those three.
        </p>
      </div>
    </section>
  );
}

function Steps() {
  const steps = [
    { icon: Upload, title: "Upload", body: "Drop in a video up to four hours long. Weak connection? The upload picks up where it stopped." },
    { icon: Sparkles, title: "Review", body: "Watch light previews, read why each was picked, fix any caption once and trim by whole sentences." },
    { icon: BellRing, title: "Export and post", body: "Vertical, square or wide in full HD. Download it, schedule it, or send it to your phone." },
  ];
  return (
    <section aria-labelledby="how" className="mx-auto max-w-6xl px-5 py-20">
      <p className="eyebrow">How it works</p>
      <h2 id="how" className="mt-3 font-display text-4xl font-extrabold tracking-tight">Three steps, about ten minutes</h2>
      <ol className="mt-10 grid gap-4 md:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.title} className="card p-6">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-full bg-ink font-display text-lg font-bold text-white">{i + 1}</span>
              <s.icon className="size-5 text-brand" strokeWidth={1.75} aria-hidden />
            </div>
            <h3 className="mt-5 font-display text-xl font-bold">{s.title}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{s.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="mx-auto max-w-6xl px-5 pb-20">
      <div className="relative overflow-hidden rounded-[40px] bg-brand px-8 py-14 text-white md:px-14">
        <div aria-hidden className="absolute -right-16 -top-16 hidden size-64 rounded-full bg-flame md:block" />
        <div aria-hidden className="absolute -bottom-20 right-24 hidden size-40 rounded-full bg-glow/90 md:block" />
        <div className="relative max-w-xl">
          <h2 className="font-display text-4xl font-extrabold tracking-tight md:text-5xl">Turn Sunday into a week of posts</h2>
          <p className="mt-4 text-lg text-white/90">Start with 15 free export minutes. No card, no trial that runs out.</p>
          <Link href="/signup" className="btn mt-8 bg-white px-7 text-base text-brand hover:bg-paper">
            Make your first clips free <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
}
