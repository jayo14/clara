import { describe, expect, it } from "vitest";
import { applyAutonomy } from "../agent/lib/autonomy";
import { devicesForModel, isOnline, type KnownDevice, operationTtlMs, pickDevice, precheck, toToolOutput } from "../agent/lib/local-bridge";
import { decidePermission } from "../agent/lib/permissions";

const now = 1_800_000_000_000;
const device = (id: string, name: string, seenAgoMs: number | null = 1000): KnownDevice => ({
  id,
  name,
  lastSeenAt: seenAgoMs === null ? null : new Date(now - seenAgoMs),
  grants: { roots: [{ name: "app", write: true, git: true, gitPush: false, commands: [["npm", "test"]] }] },
});

describe("picking a device", () => {
  it("uses the only device, or the one named", () => {
    expect(pickDevice([device("dev_a", "Mac")], undefined)).toMatchObject({ ok: true, device: { id: "dev_a" } });
    const two = [device("dev_a", "Mac"), device("dev_b", "Linux box")];
    expect(pickDevice(two, undefined).ok).toBe(false);
    expect(pickDevice(two, "linux BOX")).toMatchObject({ ok: true, device: { id: "dev_b" } });
    expect(pickDevice(two, "dev_a")).toMatchObject({ ok: true, device: { id: "dev_a" } });
    expect(pickDevice([], undefined)).toMatchObject({ ok: false, error: expect.stringMatching(/Settings → Devices/) });
  });
});

describe("precheck", () => {
  it("explains offline devices and unshared folders", () => {
    expect(precheck(device("dev_a", "Mac", null), { op: "git.status", root: "app" }, now)).toMatch(/isn't connected/);
    expect(precheck(device("dev_a", "Mac", 5 * 60_000), { op: "git.status", root: "app" }, now)).toMatch(/clara-bridge start/);
    expect(precheck(device("dev_a", "Mac"), { op: "git.status", root: "other" }, now)).toMatch(/Shared folders: app/);
    expect(precheck(device("dev_a", "Mac"), { op: "git.status", root: "app" }, now)).toBeNull();
    expect(isOnline(device("dev_a", "Mac", 10_000), now)).toBe(true);
  });

  it("gives commands longer than reads", () => {
    expect(operationTtlMs({ op: "cmd.run", root: "app", argv: ["npm", "test"], cwd: "." })).toBeGreaterThan(operationTtlMs({ op: "fs.list", root: "app", path: "." }));
  });
});

describe("tool output", () => {
  it("keeps refusals as errors", () => {
    expect(toToolOutput({ ok: false, code: "not_granted", error: "no" }, "Mac")).toEqual({ ok: false, code: "not_granted", error: "no" });
    expect(toToolOutput(null, "Mac")).toMatchObject({ ok: false, error: expect.stringMatching(/didn't answer/) });
    expect(toToolOutput({ ok: true, data: { branch: "x" } }, "Mac")).toEqual({ ok: true, device: "Mac", branch: "x" });
    expect(devicesForModel([device("dev_a", "Mac")], now)[0]).toMatchObject({ online: true, folders: [{ name: "app", commands: ["npm test"] }] });
  });
});

describe("approvals for local tools", () => {
  it("asks before a push, at every autonomy level", () => {
    expect(decidePermission("local_git", { action: "push", folder: "app" })).toBe("user-approval");
    expect(decidePermission("local_git", {})).toBe("user-approval");
    expect(decidePermission("local_git", { action: "status", folder: "app" })).toBeUndefined();
    expect(decidePermission("local_run", { folder: "app", argv: ["npm", "test"] })).toBeUndefined();
  });

  it("follows the person's autonomy level for writes and commands", () => {
    const decide = (tool: string, input: unknown, level: "autonomous" | "cautious" | "supervised") => applyAutonomy(decidePermission(tool, input), tool, level, input);
    expect(decide("local_run", { argv: ["npm", "test"] }, "autonomous")).toBeUndefined();
    expect(decide("local_run", { argv: ["npm", "test"] }, "cautious")).toBe("user-approval");
    expect(decide("local_write", { path: "a" }, "cautious")).toBeUndefined();
    expect(decide("local_write", { path: "a" }, "supervised")).toBe("user-approval");
    expect(decide("local_git", { action: "commit" }, "supervised")).toBe("user-approval");
    expect(decide("local_git", { action: "status" }, "supervised")).toBeUndefined();
    expect(decide("local_files", { action: "read" }, "supervised")).toBeUndefined();
  });
});
