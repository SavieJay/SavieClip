import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { Logo } from "@/components/logo";
import { getUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign up" };

export default async function Page() {
  if (await getUser()) redirect("/dashboard");
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-8 px-5 py-16">
      <Logo />
      <AuthForm mode="signup" />
    </main>
  );
}
