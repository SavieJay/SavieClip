import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { db } from "@/db";
import { profiles } from "@/db/schema";
import { AppHeader } from "@/components/app-header";
import { SettingsForm } from "@/components/settings-form";
import { requireUser } from "@/lib/auth";
import { activePlan } from "@/lib/billing";
import { creditBalance } from "@/lib/credits";

export const metadata: Metadata = { title: "Settings" };

export default async function Settings() {
  const user = await requireUser();
  const [profile, balance, active] = await Promise.all([
    db.query.profiles.findFirst({ where: eq(profiles.userId, user.id) }),
    creditBalance(user.id),
    activePlan(user.id),
  ]);
  return (
    <>
      <AppHeader minutesLeft={Math.floor(balance / 60)} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10">
        <h1 className="font-display text-3xl font-extrabold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-ink-soft">Signed in as {user.email}</p>
        <SettingsForm
          initial={{
            currency: (profile?.currency as "NGN" | "USD") ?? "USD",
            defaultLanguage: profile?.defaultLanguage ?? "en",
            vocabulary: profile?.vocabulary ?? "",
          }}
          plan={active.plan}
          minutesLeft={Math.floor(balance / 60)}
        />
      </main>
    </>
  );
}
