"use server";

import { revalidatePath } from "next/cache";
import { requestConnector, saveGitHubSettings } from "@shared/connectors/settings";
import { getDb } from "@shared/db/client";
import { requireUser } from "@/lib/server";

export async function requestConnectorAction(name: string): Promise<{ ok: boolean; message: string }> {
  const user = await requireUser();
  try {
    await requestConnector(await getDb(), user.userId, String(name));
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "That didn't save." };
  }
  revalidatePath("/connections");
  return { ok: true, message: "Noted. It's on the list for this Clara." };
}

export async function saveGitHubSettingsAction(input: { repoScope: "all" | "selected"; repos: string[]; askBeforeComment: boolean }): Promise<{ ok: boolean; message: string }> {
  const user = await requireUser();
  const repos = Array.isArray(input?.repos) ? input.repos.map(String) : [];
  const repoScope = input?.repoScope === "all" ? "all" : "selected";
  if (repoScope === "selected" && repos.length === 0) return { ok: false, message: "Pick at least one repository, or choose all repositories." };
  await saveGitHubSettings(await getDb(), user.userId, { repoScope, repos, askBeforeComment: input?.askBeforeComment !== false });
  revalidatePath("/connections");
  return { ok: true, message: "Saved." };
}
