import { describe, expect, it, vi } from "vitest";
import { applySignal } from "../agent/lib/run-control";
import { handleSignal, type RunRouteDeps } from "../agent/lib/run-routes";

const post = (body: unknown, type = "application/json") => new Request("https://clara.test/", { method: "POST", headers: { "content-type": type }, body: JSON.stringify(body) });
const deps = (over: Partial<RunRouteDeps> = {}): RunRouteDeps => ({ user: async () => "u1", ownsRun: async (u) => u === "u1", signal: vi.fn(async () => {}), ...over });

describe("run control", () => {
  it("pauses, resumes and stops", () => {
    const start = { paused: false, stopped: false, held: [] };
    const paused = applySignal(start, { type: "pause" });
    expect(paused.paused).toBe(true);
    expect(applySignal(paused, { type: "resume" })).toEqual(start);
    expect(applySignal(paused, { type: "stop" })).toEqual({ paused: false, stopped: true, held: [] });
  });

  it("holds back one assignment without pausing the rest", () => {
    const held = applySignal({ paused: false, stopped: false, held: [] }, { type: "hold", assignmentId: "memo" });
    expect(held).toEqual({ paused: false, stopped: false, held: ["memo"] });
    expect(applySignal(held, { type: "hold", assignmentId: "memo" }).held).toEqual(["memo"]);
    expect(applySignal(held, { type: "release", assignmentId: "memo" }).held).toEqual([]);
  });

  it("reaches only the owner's own running batch", async () => {
    const d = deps();
    expect((await handleSignal(post({ type: "note", assignmentId: "scan", text: "Include fees" }), "s1", "c1", d)).status).toBe(202);
    expect(d.signal).toHaveBeenCalledWith("clara-run:s1:c1", { type: "note", assignmentId: "scan", text: "Include fees" });
    expect((await handleSignal(post({ type: "stop" }), "s1", "c1", deps({ user: async () => null }))).status).toBe(401);
    expect((await handleSignal(post({ type: "stop" }), "s1", "c1", deps({ user: async () => "u2" }))).status).toBe(404);
    expect((await handleSignal(post({ type: "nuke" }), "s1", "c1", deps())).status).toBe(400);
    expect((await handleSignal(post({ type: "stop" }, "text/plain"), "s1", "c1", deps())).status).toBe(415);
    expect((await handleSignal(post({ type: "stop" }), "s1", "c1", deps({ signal: async () => Promise.reject(new Error("gone")) }))).status).toBe(409);
  });
});
