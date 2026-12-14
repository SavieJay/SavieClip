import { and, asc, eq, sql } from "drizzle-orm";
import type { Metadata } from "next";
import { db } from "@/db";
import { posts, socialAccounts, type Platform } from "@/db/schema";
import { AccountActions } from "@/components/account-actions";
import { AppHeader } from "@/components/app-header";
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
        <h1 className="font-display text-3xl font-extrabold tracking-tight">Accounts</h1>
        <p className="mt-2 text-ink-soft">
          Connect the places you post. We check each connection every few hours and tell you before a sign-in runs out, not after a
          post fails.
        </p>

        {connected > 0 && (
          <p role="status" className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-ok ring-1 ring-emerald-200">
            Connected {connected} account{connected === 1 ? "" : "s"}.
          </p>
        )}
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">{error}</p>}
        {attention.length > 0 && (
          <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-warn ring-1 ring-amber-200">
            {attention.length} account{attention.length === 1 ? " needs" : "s need"} attention. Reconnecting takes a few seconds.
          </p>
        )}

        <section className="mt-8 space-y-3">
          {accounts.length === 0 && <p className="card p-4 text-sm text-ink-soft">Nothing connected yet.</p>}
          {accounts.map((a) => {
            const provider = PROVIDER_OF[a.platform];
            const n = pending.get(a.id) ?? 0;
            return (
              <article key={a.id} className="card p-4 flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="flex flex-1 items-center gap-3">
                  {a.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={a.avatarUrl} alt="" className="h-10 w-10 rounded-full object-cover" />
                  ) : (
                    <div className="grid h-10 w-10 place-items-center rounded-full bg-paper text-sm font-bold ring-1 ring-line">
                      {PLATFORMS[a.platform].label[0]}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {a.name} <span className="font-normal text-ink-soft">· {PLATFORMS[a.platform].label}</span>
                    </p>
                    <p className="text-xs text-ink-soft">
                      {n > 0 ? `${n} scheduled · ` : ""}Last checked {when(a.lastCheckedAt)}
                      {a.lastPostedAt ? ` · last post ${when(a.lastPostedAt)}` : ""}
                    </p>
                    {a.status === "ok" ? (
                      <p className="mt-1 text-xs font-semibold text-ok">Connected</p>
                    ) : (
                      <p className={`mt-1 text-xs ${a.status === "expiring" ? "text-warn" : "text-red-700"}`}>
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
          <h2 className="font-display text-xl font-extrabold">Connect</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {[...ALL, ...(available.includes("test") ? (["test"] as ConnectProvider[]) : [])].map((p) =>
              available.includes(p) ? (
                <a key={p} href={`/api/social/${p}/connect`} className="card p-4 flex items-center justify-between hover:ring-ink/30">
                  <span className="font-semibold">{PROVIDER_LABEL[p]}</span>
                  <span className="text-sm font-semibold text-brand">Connect →</span>
                </a>
              ) : (
                <div key={p} className="card p-4 flex items-center justify-between opacity-60">
                  <span className="font-semibold">{PROVIDER_LABEL[p]}</span>
                  <span className="text-xs text-ink-soft">Not available yet</span>
                </div>
              ),
            )}
          </div>
          <p className="mt-3 text-xs text-ink-soft">
            Facebook &amp; Instagram connect together: choose the Pages to share, and any Instagram professional account linked to them comes
            too. For anywhere else (WhatsApp Status included), use <strong>Send to my phone</strong> on any export.
          </p>
        </section>
      </main>
    </>
  );
}
