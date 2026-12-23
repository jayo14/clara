import { hostname, platform } from "node:os";
import { randomBytes } from "node:crypto";
import {
  BridgeOperation,
  type BridgeResult,
  canonicalRequest,
  generateDeviceKeys,
  SIGNATURE_HEADERS,
  signRequest,
} from "../../../shared/bridge/protocol";
import { audit, type BridgeConfig, checkServerUrl, loadGrants, loadIdentity, saveIdentity } from "./config";
import { summarise } from "./grants";
import { runOperation } from "./ops";
import { ScreenControl } from "./screen/control";
import { screenDriver } from "./screen/drivers";

/** The bridge's side of the protocol: it only ever connects out to the Clara server. */

export async function signedFetch(config: BridgeConfig, privateKey: string, method: string, path: string, body = "", signal?: AbortSignal): Promise<Response> {
  const timestamp = String(Date.now());
  const nonce = randomBytes(18).toString("base64url");
  const signature = signRequest(privateKey, canonicalRequest(method, path, timestamp, nonce, body));
  return fetch(`${config.server}${path}`, {
    method,
    body: method === "GET" ? undefined : body,
    signal,
    headers: {
      "content-type": "application/json",
      [SIGNATURE_HEADERS.device]: config.deviceId,
      [SIGNATURE_HEADERS.timestamp]: timestamp,
      [SIGNATURE_HEADERS.nonce]: nonce,
      [SIGNATURE_HEADERS.signature]: signature,
    },
  });
}

/** Pairs this computer: makes a key that never leaves it and registers the public half. */
export async function pair(home: string, server: string, code: string, name = hostname()): Promise<string> {
  const origin = checkServerUrl(server);
  const keys = generateDeviceKeys();
  const res = await fetch(`${origin}/eve/v1/bridge/pair`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code, publicKey: keys.publicKey, name, platform: platform() }),
  });
  const body = (await res.json().catch(() => ({}))) as { deviceId?: string; error?: string };
  if (!res.ok || !body.deviceId) throw new Error(body.error ?? `Pairing failed (${res.status}).`);
  await saveIdentity(home, { server: origin, deviceId: body.deviceId }, keys.privateKey);
  return body.deviceId;
}

export interface ServeOptions {
  /** Poll once and return, for tests and `clara-bridge once`. */
  once?: boolean;
  waitSeconds?: number;
  signal?: AbortSignal;
  log?: (line: string) => void;
}

async function reportGrants(config: BridgeConfig, key: string, home: string): Promise<string> {
  const summary = JSON.stringify(summarise(await loadGrants(home)));
  const res = await signedFetch(config, key, "PUT", "/eve/v1/bridge/grants", summary);
  if (!res.ok) throw new Error(`The server refused this device (${res.status}). Pair it again if it was removed.`);
  return summary;
}

/** Runs operations as they arrive until stopped. Grants are re-read for every operation. */
export async function serve(home: string, options: ServeOptions = {}): Promise<void> {
  const log = options.log ?? ((line: string) => console.log(line));
  const identity = await loadIdentity(home);
  if (!identity) throw new Error("This computer isn't paired. Run: clara-bridge pair <server> <code>");
  const { config, privateKey } = identity;
  let reported = await reportGrants(config, privateKey, home);
  let backoff = 1000;
  const screen = new ScreenControl(screenDriver(), { log });
  while (!options.signal?.aborted) {
    try {
      const current = JSON.stringify(summarise(await loadGrants(home)));
      if (current !== reported) reported = await reportGrants(config, privateKey, home);
      const wait = options.waitSeconds ?? (options.once ? 0 : 25);
      const res = await signedFetch(config, privateKey, "GET", `/eve/v1/bridge/operations?wait=${wait}`, "", options.signal);
      if (res.status === 401) throw new Error("The server no longer accepts this device. Pair it again.");
      if (!res.ok) throw new Error(`Server error ${res.status}`);
      const { operations } = (await res.json()) as { operations: { id: string; operation: unknown }[] };
      for (const item of operations) {
        const parsed = BridgeOperation.safeParse(item.operation);
        let result: BridgeResult;
        if (!parsed.success) {
          result = { ok: false, code: "invalid", error: "The bridge doesn't recognise that operation." };
        } else {
          result = await runOperation(await loadGrants(home), parsed.data, screen);
        }
        const summary = parsed.success ? `${parsed.data.op}${"root" in parsed.data ? ` ${parsed.data.root}` : ""}` : "invalid";
        log(`${new Date().toLocaleTimeString()} ${summary} → ${result.ok ? "ok" : `${result.code}: ${result.error}`}`);
        await audit(home, { operation: item.id, op: parsed.success ? parsed.data : null, ok: result.ok, code: result.ok ? undefined : result.code });
        let body = JSON.stringify(result);
        if (Buffer.byteLength(body) > 1_900_000) body = JSON.stringify({ ok: false, code: "too_large", error: "The result was too large to send." });
        await signedFetch(config, privateKey, "POST", `/eve/v1/bridge/operations/${encodeURIComponent(item.id)}/result`, body, options.signal);
      }
      backoff = 1000;
      if (options.once) return;
    } catch (e) {
      if (options.signal?.aborted) return;
      if (e instanceof Error && /Pair it again/.test(e.message)) throw e;
      if (options.once) throw e;
      log(`Connection problem: ${e instanceof Error ? e.message : String(e)}. Retrying in ${Math.round(backoff / 1000)}s.`);
      await new Promise((r) => setTimeout(r, backoff));
      backoff = Math.min(backoff * 2, 60_000);
    }
  }
}
