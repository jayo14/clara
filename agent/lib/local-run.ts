import type { WorkflowToolContext } from "eve/tools";
import { createHook, sleep } from "eve/workflow";
import type { BridgeOperation, BridgeResult } from "../../shared/bridge/operations";
import { operationHookToken } from "./bridge-hook";
import { toToolOutput } from "./local-bridge";
import { webUserId } from "./principal";

/**
 * Sends one operation to the person's paired computer and waits for its answer without holding
 * compute (ADR 0011). Called from a workflow tool's body. The hook is registered before the
 * operation is queued, so a fast device can't answer before Clara is listening.
 */
export async function runOnDevice(ctx: WorkflowToolContext, device: string | undefined, operation: BridgeOperation): Promise<Record<string, unknown>> {
  const ownerId = webUserId(ctx.session.auth.current);
  if (!ownerId) return { ok: false, error: "Local work needs a person signed in to the Clara web app with a paired computer." };
  const sessionId = ctx.session.parent?.rootSessionId ?? ctx.session.id;

  const operationId = await newId();
  const hook = createHook<{ done: true }>({ token: operationHookToken(operationId) });
  await hook.getConflict();
  try {
    const queued = await enqueue(ownerId, device, sessionId, ctx.callId, operationId, operation);
    if (!queued.ok) return { ok: false, error: queued.error };
    const answered = await Promise.race([hook.then(() => true), sleep(queued.ttlMs).then(() => false)]);
    const result = await settle(ownerId, operationId, answered);
    return toToolOutput(result, queued.deviceName);
  } finally {
    hook.dispose();
  }
}

async function newId(): Promise<string> {
  "use step";
  const { newOperationId } = await import("../../shared/bridge/store");
  return newOperationId();
}

async function enqueue(
  ownerId: string,
  deviceRef: string | undefined,
  sessionId: string,
  callId: string,
  operationId: string,
  operation: BridgeOperation,
): Promise<{ ok: true; deviceName: string; ttlMs: number } | { ok: false; error: string }> {
  "use step";
  if (!process.env.DATABASE_URL) return { ok: false, error: "The local bridge needs Clara's database (DATABASE_URL)." };
  const [{ getDb }, store, local] = await Promise.all([
    import("../../shared/db/client"),
    import("../../shared/bridge/store"),
    import("./local-bridge"),
  ]);
  const db = await getDb();
  const picked = local.pickDevice(await store.listDevices(db, ownerId), deviceRef);
  if (!picked.ok) return picked;
  const refusal = local.precheck(picked.device, operation, Date.now());
  if (refusal) return { ok: false, error: refusal };
  const ttlMs = local.operationTtlMs(operation);
  const r = await store.enqueueOperation(db, { ownerId, deviceId: picked.device.id, sessionId, callId, operation, id: operationId, ttlMs });
  return r.ok ? { ok: true, deviceName: picked.device.name, ttlMs } : { ok: false, error: r.reason };
}

/** Reads the answer; if the device never answered, the operation is expired so it can't run late. */
async function settle(ownerId: string, operationId: string, answered: boolean): Promise<BridgeResult | null> {
  "use step";
  const [{ getDb }, store] = await Promise.all([import("../../shared/db/client"), import("../../shared/bridge/store")]);
  const db = await getDb();
  const outcome = await store.operationOutcome(db, ownerId, operationId);
  if (outcome.status === "done") {
    // The chat keeps the picture; the queue has no reason to.
    await store.forgetPicture(db, ownerId, operationId);
    return outcome.result;
  }
  if (!answered) await store.expireOperation(db, ownerId, operationId);
  return null;
}
