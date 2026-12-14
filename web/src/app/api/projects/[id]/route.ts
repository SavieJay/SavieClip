import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { loadProjectView } from "@/lib/project-view";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, user, { params }) => {
  const { id } = await params;
  return NextResponse.json(await loadProjectView(user.id, id));
});
