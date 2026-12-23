import { randomBytes, randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, gt, inArray, isNull, like, lt, or, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { bridgeDevice, bridgeNonce, bridgeOperation, bridgePairing } from "../db/schema";
import { type BridgeOperation, type BridgeResult, type GrantSummary, parsePublicKey, SIGNATURE_MAX_SKEW_MS, sha256Hex } from "./protocol";

/**
 * Pairing, devices and the operation queue for the local bridge (ADR 0011). Everything a person
 * can see or change is filtered by owner; everything a device can see or change is filtered by its
 * own id, which only a valid signature establishes.
 */

export const BRIDGE_LIMITS = {
  pairingTtlMs: 10 * 60_000,
  maxActivePairingCodes: 5,
  maxDevicesPerUser: 10,
  /** How long an operation waits for its device before it expires. */
  operationTtlMs: 2 * 60_000,
  claimBatch: 10,
} as const;

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function newCode(): string {
  const bytes = randomBytes(8);
  const chars = Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
  return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}

export function normaliseCode(code: string): string {
  const c = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}

const hashCode = (code: string) => sha256Hex(`clara-pairing:${normaliseCode(code)}`);
const shortId = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 20)}`;

export type PairingCodeResult = { ok: true; code: string; expiresAt: Date } | { ok: false; reason: string };

export async function createPairingCode(db: Db, ownerId: string, now = new Date()): Promise<PairingCodeResult> {
  const [{ n }] = await db
    .select({ n: count() })
    .from(bridgePairing)
    .where(and(eq(bridgePairing.ownerId, ownerId), isNull(bridgePairing.usedAt), gt(bridgePairing.expiresAt, now)));
  if ((n ?? 0) >= BRIDGE_LIMITS.maxActivePairingCodes) return { ok: false, reason: "Too many unused pairing codes. Wait for one to expire." };
  const code = newCode();
  const expiresAt = new Date(now.getTime() + BRIDGE_LIMITS.pairingTtlMs);
  await db.insert(bridgePairing).values({ codeHash: hashCode(code), ownerId, expiresAt });
  return { ok: true, code, expiresAt };
}

export interface PairInput {
  code: string;
  publicKey: string;
  name: string;
  platform: string;
}

export type PairResult = { ok: true; deviceId: string } | { ok: false; reason: string };

/** Spends a pairing code to register a device's public key for the code's owner. */
export async function pairDevice(db: Db, input: PairInput, now = new Date()): Promise<PairResult> {
  if (!parsePublicKey(input.publicKey)) return { ok: false, reason: "The device key isn't a valid Ed25519 public key." };
  const name = input.name.replace(/\s+/g, " ").trim().slice(0, 80) || "My computer";
  const platform = input.platform.replace(/[^\w.-]/g, "").slice(0, 32) || "unknown";
  // Spend the code atomically: only one device can use it.
  const [spent] = await db
    .update(bridgePairing)
    .set({ usedAt: now })
    .where(and(eq(bridgePairing.codeHash, hashCode(input.code)), isNull(bridgePairing.usedAt), gt(bridgePairing.expiresAt, now)))
    .returning({ ownerId: bridgePairing.ownerId });
  if (!spent) return { ok: false, reason: "That pairing code is wrong, used or expired. Create a new one in Settings → Devices." };
  const [{ n }] = await db
    .select({ n: count() })
    .from(bridgeDevice)
    .where(and(eq(bridgeDevice.ownerId, spent.ownerId), isNull(bridgeDevice.revokedAt)));
  if ((n ?? 0) >= BRIDGE_LIMITS.maxDevicesPerUser) return { ok: false, reason: "You've paired the most devices allowed. Remove one first." };
  const id = shortId("dev");
  await db.insert(bridgeDevice).values({ id, ownerId: spent.ownerId, name, platform, publicKey: input.publicKey, lastSeenAt: now });
  return { ok: true, deviceId: id };
}

/** The public key of an active (not revoked) device, for signature checks. */
export async function activeDeviceKey(db: Db, deviceId: string): Promise<string | null> {
  const [row] = await db
    .select({ publicKey: bridgeDevice.publicKey })
    .from(bridgeDevice)
    .where(and(eq(bridgeDevice.id, deviceId), isNull(bridgeDevice.revokedAt)));
  return row?.publicKey ?? null;
}

/** Records a request nonce. False when it was already used: a replayed request. */
export async function useNonce(db: Db, deviceId: string, nonce: string, now = new Date()): Promise<boolean> {
  await db.delete(bridgeNonce).where(lt(bridgeNonce.expiresAt, now));
  const rows = await db
    .insert(bridgeNonce)
    .values({ deviceId, nonce, expiresAt: new Date(now.getTime() + 2 * SIGNATURE_MAX_SKEW_MS) })
    .onConflictDoNothing()
    .returning({ nonce: bridgeNonce.nonce });
  return rows.length > 0;
}

export async function reportGrants(db: Db, deviceId: string, grants: GrantSummary, now = new Date()): Promise<void> {
  await db.update(bridgeDevice).set({ grants, lastSeenAt: now }).where(and(eq(bridgeDevice.id, deviceId), isNull(bridgeDevice.revokedAt)));
}

export async function touchDevice(db: Db, deviceId: string, now = new Date()): Promise<void> {
  await db.update(bridgeDevice).set({ lastSeenAt: now }).where(eq(bridgeDevice.id, deviceId));
}

export interface DeviceSummary {
  id: string;
  name: string;
  platform: string;
  grants: GrantSummary;
  createdAt: Date;
  lastSeenAt: Date | null;
}

export async function listDevices(db: Db, ownerId: string): Promise<DeviceSummary[]> {
  const rows = await db
    .select()
    .from(bridgeDevice)
    .where(and(eq(bridgeDevice.ownerId, ownerId), isNull(bridgeDevice.revokedAt)))
    .orderBy(desc(bridgeDevice.createdAt));
  return rows.map((r) => ({ id: r.id, name: r.name, platform: r.platform, grants: r.grants, createdAt: r.createdAt, lastSeenAt: r.lastSeenAt }));
}

/** Revokes a device: its key stops working at once and its pending operations expire. */
export async function revokeDevice(db: Db, ownerId: string, deviceId: string, now = new Date()): Promise<boolean> {
  const rows = await db
    .update(bridgeDevice)
    .set({ revokedAt: now })
    .where(and(eq(bridgeDevice.id, deviceId), eq(bridgeDevice.ownerId, ownerId), isNull(bridgeDevice.revokedAt)))
    .returning({ id: bridgeDevice.id });
  if (rows.length === 0) return false;
  await db
    .update(bridgeOperation)
    .set({ status: "expired" })
    .where(and(eq(bridgeOperation.deviceId, deviceId), inArray(bridgeOperation.status, ["pending", "claimed"])));
  return true;
}

export interface EnqueueInput {
  ownerId: string;
  deviceId: string;
  sessionId: string;
  callId: string;
  operation: BridgeOperation;
  /** A caller-chosen id, so a waiting tool can listen for it before the device can answer. */
  id?: string;
  ttlMs?: number;
}

export type EnqueueResult = { ok: true; id: string } | { ok: false; reason: string };

/** Queues an operation for one of the owner's devices. A retried tool call gets the same row. */
export async function enqueueOperation(db: Db, input: EnqueueInput, now = new Date()): Promise<EnqueueResult> {
  const [device] = await db
    .select({ id: bridgeDevice.id })
    .from(bridgeDevice)
    .where(and(eq(bridgeDevice.id, input.deviceId), eq(bridgeDevice.ownerId, input.ownerId), isNull(bridgeDevice.revokedAt)));
  if (!device) return { ok: false, reason: "That device isn't paired to this account." };
  const id = input.id ?? shortId("op");
  if (!/^op_[A-Za-z0-9]{8,40}$/.test(id)) return { ok: false, reason: "Bad operation id." };
  const inserted = await db
    .insert(bridgeOperation)
    .values({
      id,
      deviceId: input.deviceId,
      ownerId: input.ownerId,
      sessionId: input.sessionId,
      callId: input.callId,
      op: input.operation.op,
      input: input.operation,
      expiresAt: new Date(now.getTime() + (input.ttlMs ?? BRIDGE_LIMITS.operationTtlMs)),
    })
    .onConflictDoNothing()
    .returning({ id: bridgeOperation.id });
  if (inserted[0]) return { ok: true, id: inserted[0].id };
  const [prior] = await db
    .select({ id: bridgeOperation.id, ownerId: bridgeOperation.ownerId })
    .from(bridgeOperation)
    .where(and(eq(bridgeOperation.sessionId, input.sessionId), eq(bridgeOperation.callId, input.callId)));
  return prior && prior.ownerId === input.ownerId ? { ok: true, id: prior.id } : { ok: false, reason: "Couldn't queue the operation." };
}

export function newOperationId(): string {
  return shortId("op");
}

export interface ClaimedOperation {
  id: string;
  operation: BridgeOperation;
  expiresAt: string;
}

/** Hands a device its pending operations, oldest first, and marks them claimed. */
export async function claimOperations(db: Db, deviceId: string, now = new Date()): Promise<ClaimedOperation[]> {
  await db
    .update(bridgeOperation)
    .set({ status: "expired" })
    .where(and(eq(bridgeOperation.deviceId, deviceId), inArray(bridgeOperation.status, ["pending", "claimed"]), lt(bridgeOperation.expiresAt, now)));
  const pending = await db
    .select({ id: bridgeOperation.id })
    .from(bridgeOperation)
    .where(and(eq(bridgeOperation.deviceId, deviceId), eq(bridgeOperation.status, "pending")))
    .orderBy(asc(bridgeOperation.createdAt))
    .limit(BRIDGE_LIMITS.claimBatch);
  if (pending.length === 0) return [];
  const rows = await db
    .update(bridgeOperation)
    .set({ status: "claimed", claimedAt: now })
    .where(and(eq(bridgeOperation.deviceId, deviceId), eq(bridgeOperation.status, "pending"), inArray(bridgeOperation.id, pending.map((p) => p.id))))
    .returning();
  return rows
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((r) => ({ id: r.id, operation: r.input as BridgeOperation, expiresAt: r.expiresAt.toISOString() }));
}

/** Stores a device's result for its own claimed operation. False for anything else. */
export async function completeOperation(db: Db, deviceId: string, operationId: string, result: BridgeResult, now = new Date()): Promise<boolean> {
  const rows = await db
    .update(bridgeOperation)
    .set({ status: "done", result, completedAt: now })
    .where(
      and(
        eq(bridgeOperation.id, operationId),
        eq(bridgeOperation.deviceId, deviceId),
        or(eq(bridgeOperation.status, "claimed"), eq(bridgeOperation.status, "pending")),
        gt(bridgeOperation.expiresAt, now),
      ),
    )
    .returning({ id: bridgeOperation.id });
  return rows.length > 0;
}

export type OperationOutcome = { status: "pending" | "claimed" | "expired" } | { status: "done"; result: BridgeResult } | { status: "missing" };

/** The state of an operation the owner queued. */
export async function operationOutcome(db: Db, ownerId: string, operationId: string): Promise<OperationOutcome> {
  const [row] = await db
    .select({ status: bridgeOperation.status, result: bridgeOperation.result })
    .from(bridgeOperation)
    .where(and(eq(bridgeOperation.id, operationId), eq(bridgeOperation.ownerId, ownerId)));
  if (!row) return { status: "missing" };
  if (row.status === "done") return { status: "done", result: row.result as BridgeResult };
  return { status: row.status };
}

/** Removes a screenshot from a finished operation once Clara has it. */
export async function forgetPicture(db: Db, ownerId: string, operationId: string): Promise<void> {
  await db
    .update(bridgeOperation)
    .set({ result: sql`${bridgeOperation.result} #- '{data,image}'` })
    .where(and(eq(bridgeOperation.id, operationId), eq(bridgeOperation.ownerId, ownerId), like(bridgeOperation.op, "screen.%")));
}

/** Gives up on an operation that its device didn't answer in time. */
export async function expireOperation(db: Db, ownerId: string, operationId: string): Promise<void> {
  await db
    .update(bridgeOperation)
    .set({ status: "expired" })
    .where(and(eq(bridgeOperation.id, operationId), eq(bridgeOperation.ownerId, ownerId), inArray(bridgeOperation.status, ["pending", "claimed"])));
}
