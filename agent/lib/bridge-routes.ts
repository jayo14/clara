import { z } from "zod";
import { BridgeResult, checkSignedRequest, GrantSummary } from "../../shared/bridge/protocol";
import type { BridgeOperation } from "../../shared/bridge/protocol";

/**
 * HTTP handlers for paired bridges (ADR 0011). A device has no session cookie: every request but
 * pairing is signed with the device's own key, checked against the key stored at pairing, with a
 * single-use nonce. The handlers take their storage as dependencies so tests can drive them.
 */

export interface BridgeRouteDeps {
  pair(input: { code: string; publicKey: string; name: string; platform: string }): Promise<{ ok: true; deviceId: string } | { ok: false; reason: string }>;
  deviceKey(deviceId: string): Promise<string | null>;
  useNonce(deviceId: string, nonce: string): Promise<boolean>;
  claim(deviceId: string): Promise<{ id: string; operation: BridgeOperation; expiresAt: string }[]>;
  complete(deviceId: string, operationId: string, result: BridgeResult): Promise<boolean>;
  reportGrants(deviceId: string, grants: GrantSummary): Promise<void>;
  touch(deviceId: string): Promise<void>;
  /** Wakes the tool call waiting on this operation. Failure is fine: the tool also reads the row. */
  resume(operationId: string): Promise<void>;
  now(): number;
  sleep(ms: number): Promise<void>;
}

const MAX_BODY_BYTES = 2_000_000;
export const LONG_POLL_MAX_S = 25;

const json = (status: number, body: unknown) => Response.json(body, { status });

async function readBody(request: Request): Promise<string | null> {
  const text = await request.text();
  return Buffer.byteLength(text) > MAX_BODY_BYTES ? null : text;
}

function pathWithQuery(request: Request): string {
  const url = new URL(request.url);
  return `${url.pathname}${url.search}`;
}

/** Verifies a signed device request. Returns the device id, or the error response to send. */
async function authenticate(request: Request, body: string, deps: BridgeRouteDeps): Promise<{ deviceId: string } | Response> {
  const check = await checkSignedRequest(
    { method: request.method, pathWithQuery: pathWithQuery(request), body, headers: request.headers, nowMs: deps.now() },
    deps.deviceKey,
  );
  if (!check.ok) return json(check.status, { error: check.error });
  if (!(await deps.useNonce(check.deviceId, check.nonce))) return json(401, { error: "Replayed request." });
  return { deviceId: check.deviceId };
}

const PairBody = z.object({
  code: z.string().min(1).max(32),
  publicKey: z.string().min(1).max(2000),
  name: z.string().max(200).default("My computer"),
  platform: z.string().max(64).default("unknown"),
});

export async function handlePair(request: Request, deps: BridgeRouteDeps): Promise<Response> {
  const body = await readBody(request);
  if (body === null) return json(413, { error: "Too large." });
  let parsed: z.infer<typeof PairBody>;
  try {
    parsed = PairBody.parse(JSON.parse(body));
  } catch {
    return json(400, { error: "Send code, publicKey, name and platform." });
  }
  const r = await deps.pair(parsed);
  return r.ok ? json(201, { deviceId: r.deviceId }) : json(400, { error: r.reason });
}

/** Long-polls for the device's pending operations, up to `wait` seconds. */
export async function handlePoll(request: Request, deps: BridgeRouteDeps): Promise<Response> {
  const body = (await readBody(request)) ?? "";
  const auth = await authenticate(request, body, deps);
  if (auth instanceof Response) return auth;
  await deps.touch(auth.deviceId);
  const requested = Number(new URL(request.url).searchParams.get("wait") ?? "0");
  const waitMs = Math.max(0, Math.min(Number.isFinite(requested) ? requested : 0, LONG_POLL_MAX_S)) * 1000;
  const deadline = deps.now() + waitMs;
  for (;;) {
    const operations = await deps.claim(auth.deviceId);
    if (operations.length > 0 || deps.now() >= deadline || request.signal?.aborted) return json(200, { operations });
    await deps.sleep(Math.min(1000, Math.max(0, deadline - deps.now())));
  }
}

export async function handleResult(request: Request, operationId: string, deps: BridgeRouteDeps): Promise<Response> {
  const body = await readBody(request);
  if (body === null) return json(413, { error: "Result too large." });
  const auth = await authenticate(request, body, deps);
  if (auth instanceof Response) return auth;
  let result: BridgeResult;
  try {
    result = BridgeResult.parse(JSON.parse(body));
  } catch {
    return json(400, { error: "Not a bridge result." });
  }
  if (!(await deps.complete(auth.deviceId, operationId, result))) return json(404, { error: "No such open operation for this device." });
  await deps.resume(operationId).catch(() => undefined);
  return json(200, { ok: true });
}

export async function handleGrants(request: Request, deps: BridgeRouteDeps): Promise<Response> {
  const body = (await readBody(request)) ?? "";
  const auth = await authenticate(request, body, deps);
  if (auth instanceof Response) return auth;
  let grants: GrantSummary;
  try {
    grants = GrantSummary.parse(JSON.parse(body));
  } catch {
    return json(400, { error: "Not a grant summary." });
  }
  await deps.reportGrants(auth.deviceId, grants);
  return json(200, { ok: true });
}

/** The hook token a waiting tool call listens on for one operation. */
export const operationHookToken = (operationId: string) => `clara-bridge:${operationId}`;

/** Production dependencies: Clara's Postgres and eve's workflow hooks. */
export function dbBridgeDeps(): BridgeRouteDeps {
  const load = async () => {
    const [{ getDb }, store] = await Promise.all([import("../../shared/db/client"), import("../../shared/bridge/store")]);
    return { db: await getDb(), store };
  };
  return {
    async pair(input) {
      const { db, store } = await load();
      return store.pairDevice(db, input);
    },
    async deviceKey(id) {
      const { db, store } = await load();
      return store.activeDeviceKey(db, id);
    },
    async useNonce(id, nonce) {
      const { db, store } = await load();
      return store.useNonce(db, id, nonce);
    },
    async claim(id) {
      const { db, store } = await load();
      return store.claimOperations(db, id);
    },
    async complete(id, op, result) {
      const { db, store } = await load();
      return store.completeOperation(db, id, op, result);
    },
    async reportGrants(id, grants) {
      const { db, store } = await load();
      await store.reportGrants(db, id, grants);
    },
    async touch(id) {
      const { db, store } = await load();
      await store.touchDevice(db, id);
    },
    async resume(op) {
      const { resumeHook } = await import("eve/workflow/api");
      await resumeHook(operationHookToken(op), { done: true });
    },
    now: () => Date.now(),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  };
}
