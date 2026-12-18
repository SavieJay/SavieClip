import { and, asc, eq, sql } from "drizzle-orm";
import type { Metadata } from "next";
import { AlertTriangle, CheckCircle2, ChevronRight, Link2, Plus } from "lucide-react";
import { db } from "@/db";
import { posts, socialAccounts, type Platform } from "@/db/schema";
import { AccountActions } from "@/components/account-actions";
import { AppHeader } from "@/components/app-header";
import { EmptyState, PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";
import { creditBalance } from "@/lib/credits";
import { availableProviders, PROVIDER_LABEL, type ConnectProvider } from "@/lib/social/oauth";
import { PLATFORMS } from "@/lib/social/platforms";

export const metadata: Metadata = { title: "Accounts" };

const PROVIDER_OF: Record<Platform, ConnectProvider> = {
  youtube: "youtube",
  tiktok: "tiktok",
  facebook: "meta",
  instagram: "meta",
  x: "x",
  test: "test",
};

const ALL: ConnectProvider[] = ["youtube", "tiktok", "meta", "x"];

const when = (d: Date | null) =>
  d ? d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC" : "never";

export default async function Accounts({ searchParams }: PageProps<"/accounts">) {
  const user = await requireUser();
  const q = await searchParams;
  const [balance, accounts, upcoming] = await Promise.all([
    creditBalance(user.id),
    db.select().from(socialAccounts).where(eq(socialAccounts.userId, user.id)).orderBy(asc(socialAccounts.platform), asc(socialAccounts.name)),
    db
      .select({ accountId: posts.accountId, n: sql<number>`count(*)::int` })
      .from(posts)
      .where(and(eq(posts.userId, user.id), eq(posts.status, "scheduled")))
      .groupBy(posts.accountId),
  ]);
  const pending = new Map(upcoming.map((u) => [u.accountId, u.n]));
  const available = availableProviders();
  const connected = typeof q.connected === "string" ? Number(q.connected) : 0;
  const error = typeof q.error === "string" ? q.error : null;
  const attention = accounts.filter((a) => a.status !== "ok");

  return (
    <>
      <AppHeader minutesLeft={Math.floor(balance / 60)} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10">
        <PageHeader
          title="Accounts"
          intro="Connect the places you post. We check each connection every few hours and tell you before a sign-in runs out, not after a post fails."
        />

        {connected > 0 && (
          <p role="status" className="rise mt-4 rounded-2xl bg-ok/10 px-4 py-3 text-sm text-ok ring-1 ring-ok/20">
            Connected {connected} account{connected === 1 ? "" : "s"}.
          </p>
        )}
        {error && <p role="alert" className="rise mt-4 rounded-2xl bg-bad/10 px-4 py-3 text-sm text-bad ring-1 ring-bad/20">{error}</p>}
        {attention.length > 0 && (
          <p className="mt-4 flex items-center gap-2 rounded-2xl bg-warn/10 px-4 py-3 text-sm text-warn ring-1 ring-warn/20">
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            {attention.length} account{attention.length === 1 ? " needs" : "s need"} attention. Reconnecting takes a few seconds.
          </p>
        )}

        <section className="stagger mt-8 space-y-3">
          {accounts.length === 0 && (
            <EmptyState icon={<Link2 className="size-6" />} title="Nothing connected yet">
              Connect an account below and you can post clips straight from SavieClip.
            </EmptyState>
          )}
          {accounts.map((a) => {
            const provider = PROVIDER_OF[a.platform];
            const n = pending.get(a.id) ?? 0;
            return (
              <article key={a.id} className={`card group flex flex-col gap-4 p-4 transition duration-300 hover:-translate-y-0.5 hover:shadow-lift sm:flex-row sm:items-center sm:p-5 ${a.status === "ok" ? "" : "ring-1 ring-warn/30"}`}>
                <div className="flex min-w-0 flex-1 items-start gap-3.5">
                  <span className="relative shrink-0">
                    {a.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={a.avatarUrl} alt="" className="size-11 rounded-full object-cover transition-transform duration-300 group-hover:scale-105" />
                    ) : (
                      <div className="grid size-11 place-items-center rounded-full bg-gradient-to-br from-night to-[#4a2a22] font-display text-base font-bold text-white transition-transform duration-300 group-hover:scale-105">
                        {PLATFORMS[a.platform].label[0]}
                      </div>
                    )}
                    <span aria-hidden className={`absolute -bottom-0.5 -right-0.5 flex size-3.5 rounded-full ring-2 ring-surface ${a.status === "ok" ? "bg-ok" : a.status === "expiring" ? "bg-warn" : "bg-bad"}`}>
                      {a.status !== "ok" && <span className="live-ping absolute inline-flex size-full rounded-full bg-inherit opacity-70" />}
                    </span>
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {a.name} <span className="font-normal text-ink-soft">· {PLATFORMS[a.platform].label}</span>
                    </p>
                    <p className="mt-0.5 text-sm text-ink-soft">
                      {n > 0 ? `${n} scheduled · ` : ""}Last checked {when(a.lastCheckedAt)}
                      {a.lastPostedAt ? ` · last post ${when(a.lastPostedAt)}` : ""}
                    </p>
                    {a.status === "ok" ? (
                      <p className="mt-1.5 flex items-center gap-1 text-sm font-semibold text-ok"><CheckCircle2 className="size-4" aria-hidden /> Connected</p>
                    ) : (
                      <p className={`mt-1.5 text-sm ${a.status === "expiring" ? "text-warn" : "text-bad"}`}>
                        <strong>{a.status === "expiring" ? "Reconnect soon." : "Needs reconnecting."}</strong> {a.statusDetail}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {a.status !== "ok" && available.includes(provider) && (
                    <a href={`/api/social/${provider}/connect`} className="btn-primary btn-sm">Reconnect</a>
                  )}
                  <AccountActions id={a.id} name={a.name} upcoming={n} />
                </div>
              </article>
            );
          })}
        </section>

        <section className="mt-10">
          <h2 className="font-display text-2xl font-extrabold">Connect a new account</h2>
          <div className="stagger mt-3 grid gap-3 sm:grid-cols-2">
            {[...ALL, ...(available.includes("test") ? (["test"] as ConnectProvider[]) : [])].map((p) =>
              available.includes(p) ? (
                <a key={p} href={`/api/social/${p}/connect`} className="card tile group flex min-h-16 items-center justify-between gap-3 p-4">
                  <span className="flex items-center gap-3 font-semibold"><span className="grid size-9 place-items-center rounded-xl bg-brand-soft text-accent transition duration-300 group-hover:rotate-90 group-hover:bg-brand group-hover:text-white" aria-hidden><Plus className="size-4" /></span>{PROVIDER_LABEL[p]}</span>
                  <span className="flex items-center gap-0.5 text-sm font-semibold text-accent">Connect <ChevronRight className="size-4 transition-transform duration-300 group-hover:translate-x-1" aria-hidden /></span>
                </a>
              ) : (
                <div key={p} className="card flex min-h-16 items-center justify-between gap-3 bg-surface/60 p-4 text-ink-soft">
                  <span className="font-semibold">{PROVIDER_LABEL[p]}</span>
                  <span className="chip shrink-0 whitespace-nowrap bg-paper text-ink-soft">Not available yet</span>
                </div>
              ),
            )}
          </div>
          <p className="mt-4 text-sm leading-relaxed text-ink-soft">
            Facebook &amp; Instagram connect together: choose the Pages to share, and any Instagram professional account linked to them comes
            too. For anywhere else (WhatsApp Status included), use <strong>Send to my phone</strong> on any export.
          </p>
        </section>
      </main>
    </>
  );
}
