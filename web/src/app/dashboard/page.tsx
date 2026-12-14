import { desc, eq, sql } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { clips, profiles, projects } from "@/db/schema";
import { AppHeader } from "@/components/app-header";
import { NewProject } from "@/components/new-project";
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

export default async function Dashboard() {
  const user = await requireUser();
  const [rows, balance, profile] = await Promise.all([
    db
      .select({
        id: projects.id,
        title: projects.title,
        status: projects.status,
        durationSec: projects.durationSec,
        createdAt: projects.createdAt,
        clipCount: sql<number>`(select count(*)::int from ${clips} where ${clips.projectId} = ${projects.id} and not ${clips.deleted})`,
      })
      .from(projects)
      .where(eq(projects.userId, user.id))
      .orderBy(desc(projects.createdAt))
      .limit(100),
    creditBalance(user.id),
    db.query.profiles.findFirst({ where: eq(profiles.userId, user.id) }),
  ]);

  return (
    <>
      <AppHeader minutesLeft={Math.floor(balance / 60)} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10">
        <h1 className="font-display text-3xl font-extrabold tracking-tight">Hi, {user.name.split(" ")[0]}</h1>
        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_1.3fr]">
          <NewProject defaultLanguage={profile?.defaultLanguage ?? "en"} />
          <section>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-soft">Your projects</h2>
            {rows.length === 0 ? (
              <div className="card p-8 text-center text-sm text-ink-soft">
                Nothing here yet. Upload your first video and the clips will show up here.
              </div>
            ) : (
              <ul className="space-y-3">
                {rows.map((p) => (
                  <li key={p.id}>
                    <Link href={`/projects/${p.id}`} className="card flex items-center justify-between gap-4 p-4 transition hover:border-ink/30">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{p.title}</p>
                        <p className="mt-0.5 text-xs text-ink-soft">
                          {p.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                          {p.durationSec ? ` · ${duration(p.durationSec)}` : ""}
                          {p.clipCount ? ` · ${p.clipCount} clips` : ""}
                        </p>
                      </div>
                      <StatusBadge status={p.status} />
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
