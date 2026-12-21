"use server";

import { revalidatePath } from "next/cache";
import { createPairingCode, revokeDevice } from "../../../../../shared/bridge/store";
import { getDb } from "../../../../../shared/db/client";
import { requireUser } from "@/lib/server";

// Each action re-checks the signed-in user; the client never names whose devices to change.

export async function createPairingCodeAction(): Promise<{ ok: true; code: string; expiresAt: string } | { ok: false; message: string }> {
  const user = await requireUser();
  const r = await createPairingCode(await getDb(), user.userId);
  return r.ok ? { ok: true, code: r.code, expiresAt: r.expiresAt.toISOString() } : { ok: false, message: r.reason };
}

export async function removeDeviceAction(deviceId: string): Promise<{ ok: boolean; message: string }> {
  const user = await requireUser();
  const ok = await revokeDevice(await getDb(), user.userId, String(deviceId));
  revalidatePath("/settings/devices");
  return ok ? { ok: true, message: "Removed. That computer can no longer reach Clara." } : { ok: false, message: "That device no longer exists." };
}
