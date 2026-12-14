import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { ProjectView } from "@/components/project-view";
import { HttpError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { loadProjectView } from "@/lib/project-view";

export const metadata: Metadata = { title: "Project" };

export default async function ProjectPage({ params }: PageProps<"/projects/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const view = await loadProjectView(user.id, id).catch((err) => {
    if (err instanceof HttpError && err.status === 404) notFound();
    throw err;
  });
  return (
    <>
      <AppHeader minutesLeft={Math.floor(view.balanceSeconds / 60)} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10">
        <ProjectView initial={view} />
      </main>
    </>
  );
}
