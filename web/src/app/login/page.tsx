import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { AuthLayout } from "@/components/auth-layout";
import { getUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Log in" };

export default async function Page() {
  if (await getUser()) redirect("/dashboard");
  return (
    <AuthLayout>
      <AuthForm mode="login" />
    </AuthLayout>
  );
}
