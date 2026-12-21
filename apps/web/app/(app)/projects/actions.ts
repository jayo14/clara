"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "../../../../shared/db/client";
import { assignChat, createProject, deleteProject, updateProject } from "../../../../shared/projects";
import { requireUser } from "@/lib/server";

// Each action re-checks the signed-in user; the client never names whose projects to change.

export interface ProjectActionResult {
  ok: boolean;
  message: string;
}

export async function createProjectAction(name: string, instructions: string): Promise<ProjectActionResult> {
  const user = await requireUser();
  const r = await createProject(await getDb(), user.userId, { name: String(name ?? ""), instructions: String(instructions ?? "") });
  if (!r.ok) return { ok: false, message: r.reason };
  revalidatePath("/projects");
  redirect(`/projects/${encodeURIComponent(r.project.id)}`);
}

export async function updateProjectAction(id: string, name: string, instructions: string): Promise<ProjectActionResult> {
  const user = await requireUser();
  const r = await updateProject(await getDb(), user.userId, String(id), { name: String(name ?? ""), instructions: String(instructions ?? "") });
  revalidatePath(`/projects/${encodeURIComponent(String(id))}`);
  return r.ok ? { ok: true, message: "Saved. Clara uses it from the next message in each of the project's chats." } : { ok: false, message: r.reason };
}

export async function deleteProjectAction(id: string): Promise<ProjectActionResult> {
  const user = await requireUser();
  const gone = await deleteProject(await getDb(), user.userId, String(id));
  if (!gone) return { ok: false, message: "That project no longer exists." };
  revalidatePath("/projects");
  redirect("/projects");
}

export async function moveChatAction(sessionId: string, projectId: string | null): Promise<ProjectActionResult> {
  const user = await requireUser();
  const ok = await assignChat(await getDb(), user.userId, String(sessionId), projectId ? String(projectId) : null);
  revalidatePath("/chats");
  revalidatePath("/projects");
  return ok ? { ok: true, message: "Moved." } : { ok: false, message: "Couldn't move that chat." };
}
