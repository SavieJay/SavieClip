import { and, desc, eq, gte, lt, ne, sql } from "drizzle-orm";
import { AlertTriangle, CalendarDays, ChevronRight, Clapperboard, Play, ShieldCheck, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { posts, profiles, projects, socialAccounts } from "@/db/schema";
import { AppHeader } from "@/components/app-header";
import { CountUp } from "@/components/count-up";
import { NewProject } from "@/components/new-project";
import { uploadsOpen } from "@/lib/env";
import { StatusBadge } from "@/components/status-badge";
import { requireUser } from "@/lib/auth";
import { creditBalance } from "@/lib/credits";

export const metadata: Metadata = { title: "Projects" };

const duration = (s: number | null) => {
  if (!s) return "";
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return h ? `${h} h ${m} min` : `${m} min`;
};

const inDays = (n: number) => new Date(Date.now() + n * 864e5);

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ import?: string }> }) {
  const params = await searchParams;
  const importUrl = typeof params.import === "string" ? params.import.slice(0, 2000) : "";
  const user = await requireUser(importUrl ? `/dashboard?import=${encodeURIComponent(importUrl)}` : undefined);
  const [rows, balance, profile, [upcoming], [attention]] = await Promise.all([
    db
      .select({
        id: projects.id,
        title: projects.title,
        status: projects.status,
        durationSec: projects.durationSec,
        createdAt: projects.createdAt,
        // Table names written out: inside a subquery drizzle leaves columns unqualified, so "id" would mean clips.id.
        clipCount: sql<number>`(select count(*)::int from clips c where c.project_id = "projects"."id" and not c.deleted)`,
      })
      .from(projects)
      .where(eq(projects.userId, user.id))
      .orderBy(desc(projects.createdAt))
      .limit(100),
    creditBalance(user.id),
    db.query.profiles.findFirst({ where: eq(profiles.userId, user.id) }),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(posts)
      .where(and(eq(posts.userId, user.id), eq(posts.status, "scheduled"), lt(posts.scheduledAt, inDays(7)), gte(posts.scheduledAt, inDays(-1)))),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(socialAccounts)
      .where(and(eq(socialAccounts.userId, user.id), ne(socialAccounts.status, "ok"))),
  ]);
  const minutes = Math.floor(balance / 60);
  const readyClips = rows.reduce((n, p) => n + (p.clipCount ?? 0), 0);

  return (
    <>
      <AppHeader minutesLeft={minutes} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8 lg:px-10 lg:py-10">
        <div className="relative">
          <div aria-hidden className="pointer-events-none absolute -left-10 -top-16 -z-10 h-48 w-[28rem] max-w-full opacity-30">
            <div className="aurora-a absolute left-0 top-0 size-48 rounded-full bg-flame/50 blur-[80px]" />
            <div className="aurora-b absolute left-40 top-6 size-40 rounded-full bg-glow/50 blur-[80px]" />
          </div>
          <p className="eyebrow blur-rise">Projects</p>
          <h1 className="blur-rise mt-1 font-display text-3xl font-extrabold tracking-tight [animation-delay:80ms] md:text-4xl">
            Hi, {user.name.split(" ")[0]}
          </h1>
          <p className="blur-rise mt-1 text-ink-soft [animation-delay:160ms]">
            {rows.length === 0 ? "Upload your first video to get a week of clips." : "Here’s how your clips are doing."}
          </p>
        </div>

        <div className="stagger mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat href="/billing" icon={Sparkles} value={minutes} label="export minutes left" tone="dark" />
          <Stat href="/dashboard#projects" icon={Clapperboard} value={readyClips} label={readyClips === 1 ? "clip found" : "clips found"} />
          <Stat href="/calendar" icon={CalendarDays} value={upcoming.n} label={upcoming.n === 1 ? "post this week" : "posts this week"} />
          {attention.n > 0 ? (
            <Stat href="/accounts" icon={AlertTriangle} value={attention.n} label={attention.n === 1 ? "account needs you" : "accounts need you"} tone="warn" />
          ) : (
            <Stat href="/accounts" icon={ShieldCheck} value="All" label="accounts healthy" />
          )}
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.2fr] [&>*]:min-w-0">
          <NewProject defaultLanguage={profile?.defaultLanguage ?? "en"} open={uploadsOpen} importUrl={importUrl} />
          <section id="projects" aria-labelledby="projects-title">
            <h2 id="projects-title" className="eyebrow mb-3">Your projects</h2>
            {rows.length === 0 ? (
              <div className="card flex flex-col items-center gap-3 p-10 text-center">
                <span className="float grid size-12 place-items-center rounded-2xl bg-paper text-ink-soft">
                  <Clapperboard className="size-6" strokeWidth={1.75} aria-hidden />
                </span>
                <p className="font-semibold">Nothing here yet</p>
                <p className="max-w-xs text-sm text-ink-soft">Upload your first video and the clips will show up here in a few minutes.</p>
              </div>
            ) : (
              <ul className="space-y-3">
                {rows.map((p) => (
                  <li key={p.id}>
                    <Link href={`/projects/${p.id}`} className="tile group flex items-center gap-4 p-4">
                      <span className="relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-2xl bg-gradient-to-br from-[#3a3348] via-stage to-[#4a2a22] text-white">
                        <span aria-hidden className="absolute -right-3 -top-3 size-8 rounded-full bg-flame/50 blur-md transition-transform duration-500 group-hover:scale-150" />
                        <Play className="relative size-5 fill-current transition-transform duration-300 group-hover:scale-110" strokeWidth={1.75} aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold transition-colors duration-200 group-hover:text-accent">{p.title}</p>
                        <p className="mt-0.5 text-sm text-ink-soft">
                          {p.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                          {p.durationSec ? ` · ${duration(p.durationSec)}` : ""}
                          {p.clipCount ? ` · ${p.clipCount} clips` : ""}
                        </p>
                        <span className="mt-2 flex sm:hidden"><StatusBadge status={p.status} /></span>
                      </div>
                      <span className="hidden sm:flex"><StatusBadge status={p.status} /></span>
                      <ChevronRight className="size-5 shrink-0 text-ink-soft transition-transform duration-300 group-hover:translate-x-1 group-hover:text-ink" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>
    </>
  );
}

function Stat({
  href,
  icon: Icon,
  value,
  label,
  tone = "light",
}: {
  href: string;
  icon: typeof Sparkles;
  value: number | string;
  label: string;
  tone?: "light" | "dark" | "warn";
}) {
  const styles = {
    light: "tile",
    dark: "rounded-3xl bg-night text-white shadow-lift transition duration-300 hover:-translate-y-0.5 hover:shadow-[0_14px_34px_rgb(242_84_45/0.25)]",
    warn: "rounded-3xl bg-warn/10 text-warn ring-1 ring-warn/25 transition duration-300 hover:-translate-y-0.5 hover:bg-warn/15",
  };
  return (
    <Link href={href} className={`group relative flex flex-col gap-3 overflow-hidden p-4 md:p-5 ${styles[tone]}`}>
      {tone === "dark" && (
        <span aria-hidden className="pointer-events-none absolute inset-0">
          <span className="aurora-a absolute -right-8 -top-10 size-28 rounded-full bg-flame/45 blur-2xl" />
          <span className="aurora-b absolute -bottom-12 right-10 size-20 rounded-full bg-glow/30 blur-2xl" />
        </span>
      )}
      <Icon className={`relative size-5 transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110 ${tone === "dark" ? "text-glow" : tone === "warn" ? "" : "text-accent"}`} strokeWidth={1.75} aria-hidden />
      <span className="relative">
        <span className="block font-display text-3xl font-bold leading-none">{typeof value === "number" ? <CountUp value={value} /> : value}</span>
        <span className={`mt-1 block text-sm ${tone === "dark" ? "text-white/75" : tone === "warn" ? "" : "text-ink-soft"}`}>{label}</span>
      </span>
    </Link>
  );
}
