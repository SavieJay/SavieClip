import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { db } from "@/db";
import { profiles } from "@/db/schema";
import { AppHeader } from "@/components/app-header";
import { PageHeader } from "@/components/page-header";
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
        <PageHeader title="Settings" intro={`Signed in as ${user.email}`} />
        <SettingsForm
          initial={{
            currency: (profile?.currency as "NGN" | "USD") ?? "USD",
            defaultLanguage: profile?.defaultLanguage ?? "en",
            vocabulary: profile?.vocabulary ?? "",
            scriptureCards: profile?.scriptureCards ?? true,
            scriptureTranslation: profile?.scriptureTranslation ?? "KJV",
            requireApproval: profile?.requireApproval ?? false,
            approverName: profile?.approverName ?? "",
          }}
          plan={active.plan}
          minutesLeft={Math.floor(balance / 60)}
        />
      </main>
    </>
  );
}
