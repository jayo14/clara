import { type BridgeOperation, type BridgeResult, type GrantSummary, isScreenOperation } from "../../shared/bridge/operations";

/**
 * Clara's side of the local bridge (ADR 0011), pure. The device enforces every grant itself; these
 * checks only give Clara a clear answer early and pick which computer to use.
 */

export interface KnownDevice {
  id: string;
  name: string;
  grants: GrantSummary;
  lastSeenAt: Date | null;
}

/** A device that polled within this window is treated as online. */
export const ONLINE_WINDOW_MS = 90_000;

export function isOnline(device: Pick<KnownDevice, "lastSeenAt">, nowMs: number): boolean {
  return device.lastSeenAt !== null && nowMs - device.lastSeenAt.getTime() < ONLINE_WINDOW_MS;
}

export type DevicePick = { ok: true; device: KnownDevice } | { ok: false; error: string };

/** Picks the device by id or name; with none named, the only paired one. */
export function pickDevice(devices: readonly KnownDevice[], ref: string | undefined): DevicePick {
  if (devices.length === 0) {
    return { ok: false, error: "No computer is paired. Ask the person to pair one in Settings → Devices and run `clara-bridge start` on it." };
  }
  if (!ref) {
    if (devices.length === 1) return { ok: true, device: devices[0]! };
    return { ok: false, error: `Several computers are paired (${devices.map((d) => d.name).join(", ")}). Pass device.` };
  }
  const needle = ref.trim().toLowerCase();
  const found = devices.filter((d) => d.id === ref || d.name.toLowerCase() === needle);
  if (found.length === 1) return { ok: true, device: found[0]! };
  return { ok: false, error: found.length === 0 ? `No paired computer called "${ref}".` : `More than one computer is called "${ref}". Use its id.` };
}

/** An early, friendly refusal based on what the device last reported. The device still decides. */
export function precheck(device: KnownDevice, op: BridgeOperation, nowMs: number): string | null {
  if (!isOnline(device, nowMs)) {
    return `${device.name} isn't connected. Ask the person to run \`clara-bridge start\` on it.`;
  }
  if (isScreenOperation(op)) {
    return device.grants.screen ? null : `Screen control is off on ${device.name}. The person allows each app there with \`clara-bridge screen allow <app>\` (\`clara-bridge screen apps\` lists the open ones).`;
  }
  const root = device.grants.roots.find((r) => r.name === op.root);
  if (!root) {
    const names = device.grants.roots.map((r) => r.name);
    return `${device.name} doesn't share a folder called "${op.root}".${names.length ? ` Shared folders: ${names.join(", ")}.` : " No folders are shared yet."} The person shares one with \`clara-bridge grant <name> <folder>\`.`;
  }
  return null;
}

/** How long Clara waits for each kind of operation. Commands may run for up to two minutes. */
export function operationTtlMs(op: BridgeOperation): number {
  if (op.op === "cmd.run" || op.op === "cmd.shell") return 4 * 60_000;
  if (op.op === "git.push" || op.op === "git.commit") return 3 * 60_000;
  return 2 * 60_000;
}

/** What the model sees. Errors stay errors so Clara doesn't mistake a refusal for success. */
export function toToolOutput(result: BridgeResult | null, deviceName: string): Record<string, unknown> {
  if (!result) return { ok: false, error: `${deviceName} didn't answer in time. It may be offline or busy.` };
  if (!result.ok) return { ok: false, code: result.code, error: result.error };
  return { ok: true, device: deviceName, ...(typeof result.data === "object" && result.data !== null ? (result.data as object) : { data: result.data }) };
}

export function devicesForModel(devices: readonly KnownDevice[], nowMs: number) {
  return devices.map((d) => ({
    id: d.id,
    name: d.name,
    online: isOnline(d, nowMs),
    ...(d.grants.screen ? { screenApps: d.grants.screen.apps } : {}),
    folders: d.grants.roots.map((r) => ({
      name: r.name,
      write: r.write,
      git: r.git,
      push: r.gitPush,
      ...(r.shell ? { shell: true } : {}),
      commands: r.commands.map((c) => c.join(" ")),
    })),
  }));
}
