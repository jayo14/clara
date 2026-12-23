"use server";

import { revalidatePath } from "next/cache";
import {
  choosePreferredProvider,
  removeProviderKey,
  saveProviderKey,
  type ActionResult,
} from "@shared/key-actions";
import { localModelFromEnv } from "@shared/models";
import { getKeyStore, requireUser } from "@/lib/server";

// Each action re-checks the signed-in user; the client never names whose keys to change.

export async function saveKeyAction(provider: string, key: string): Promise<ActionResult> {
  const user = await requireUser();
  const result = await saveProviderKey(await getKeyStore(), user.userId, { provider, key });
  revalidatePath("/settings/keys");
  return result;
}

export async function removeKeyAction(provider: string): Promise<ActionResult> {
  const user = await requireUser();
  const result = await removeProviderKey(await getKeyStore(), user.userId, provider);
  revalidatePath("/settings/keys");
  return result;
}

export async function preferProviderAction(provider: string): Promise<ActionResult> {
  const user = await requireUser();
  const result = await choosePreferredProvider(await getKeyStore(), user.userId, provider, localModelFromEnv() !== null);
  revalidatePath("/settings/keys");
  return result;
}
