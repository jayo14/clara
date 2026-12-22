import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { classifyElement, guardAction, inputProblem, isPublicUrl, type PageElement, personActionAad, personCommands } from "../agent/lib/computer";
import { type ComputerRouteDeps, handleComputer } from "../agent/lib/computer-routes";
import { decidePermission } from "../agent/lib/permissions";
import { advanceSteps, closeComputer, getComputer, openComputer, patchComputer } from "../shared/computer";
import { decryptSecret, encryptSecret } from "../shared/crypto";
import { addUser, testDb } from "./helpers/db";

const el = (over: Partial<PageElement>): PageElement => ({ tag: "button", type: "", label: "", autocomplete: "", submits: false, form: null, ...over });
const form = (over: Partial<NonNullable<PageElement["form"]>> = {}) => ({ method: "post", search: false, hasPassword: false, submitLabel: "", ...over });

describe("what Clara may do in the browser", () => {
  it("leaves secrets and signing in to the person", () => {
    expect(classifyElement(el({ tag: "input", type: "password" }), "fill")).toBe("secret");
    expect(classifyElement(el({ tag: "input", autocomplete: "cc-number" }), "fill")).toBe("secret");
    expect(classifyElement(el({ tag: "input", label: "Verification code" }), "fill")).toBe("secret");
    expect(classifyElement(el({ label: "Log in" }), "click")).toBe("sign-in");
    expect(classifyElement(el({ label: "Continue", submits: true, form: form({ hasPassword: true }) }), "click")).toBe("sign-in");
    expect(guardAction("secret", true).ok).toBe(false);
    expect(guardAction("sign-in", true).ok).toBe(false);
  });

  it("treats committing controls as final, whatever the model says", () => {
    expect(classifyElement(el({ label: "Buy now" }), "click")).toBe("final");
    expect(classifyElement(el({ label: "Weiter", submits: true, form: form() }), "click")).toBe("final");
    expect(classifyElement(el({ tag: "input", submits: true, form: form({ submitLabel: "Send" }) }), "press")).toBe("final");
    expect(guardAction("final", false).ok).toBe(false);
    expect(guardAction("final", true).ok).toBe(true);
    expect(decidePermission("computer", { action: "click", final: true })).toBe("user-approval");
    expect(decidePermission("computer", { action: "click" })).toBeUndefined();
  });

  it("lets ordinary reading and searching go on", () => {
    expect(classifyElement(el({ tag: "a", label: "Order history" }), "click")).toBe("ordinary");
    expect(classifyElement(el({ tag: "input", submits: true, form: form({ search: true }) }), "press")).toBe("ordinary");
    expect(classifyElement(el({ label: "Show fees" }), "click")).toBe("ordinary");
  });

  it("opens public websites only", () => {
    expect(isPublicUrl("https://gateway-b.example/pricing")).toBe(true);
    for (const url of ["file:///etc/passwd", "http://localhost:3000", "http://169.254.169.254/latest", "http://10.0.0.1", "http://[::1]/", "https://user:pw@example.com", "javascript:alert(1)", "http://metadata.internal"]) {
      expect(isPublicUrl(url), url).toBe(false);
    }
    expect(inputProblem({ action: "open", step: "Opening", url: "http://127.0.0.1" })).not.toBeNull();
    expect(personCommands({ type: "open", url: "http://localhost" })).toEqual([]);
  });

  it("puts the person's click where they saw it", () => {
    expect(personCommands({ type: "click", x: 0.5, y: 0.5 })[0]).toEqual(["mouse", "move", "525", "350"]);
  });
});

describe("the computer's record", () => {
  it("moves steps along and keeps the ones ahead", () => {
    const one = advanceSteps([], "Open the page", ["Read the fees", "Copy the rates"]);
    const two = advanceSteps(one, "Read the fees");
    expect(two.map((s) => [s.label, s.state])).toEqual([["Open the page", "done"], ["Read the fees", "active"], ["Copy the rates", "pending"]]);
    expect(advanceSteps(two, "Read the fees")).toEqual(two);
  });

  it("belongs to one person and closes with the work", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    await addUser(db, "u2");
    await openComputer(db, "u1", "s1");
    await expect(openComputer(db, "u2", "s1")).rejects.toThrow();
    await patchComputer(db, "u1", "s1", { driver: "user", steps: advanceSteps([], "Open", ["Later"]) });
    await closeComputer(db, "u1", "s1");
    expect(await getComputer(db, "u1", "s1")).toMatchObject({ status: "closed", driver: "clara", steps: [{ label: "Open", state: "done" }] });
  });
});

describe("taking control", () => {
  const post = (body: unknown) => new Request("https://clara.test/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const ring = { current: { version: 1, key: randomBytes(32) }, previous: [] };
  const deps = (driver: "clara" | "user", over: Partial<ComputerRouteDeps> = {}): ComputerRouteDeps => ({
    user: async () => "u1",
    load: async (u) => (u === "u1" ? ({ driver, status: "active" } as never) : null),
    setDriver: vi.fn(async () => {}),
    signal: vi.fn(async () => {}),
    seal: async (userId, sessionId, action) => encryptSecret(JSON.stringify(action), personActionAad(userId, sessionId), ring),
    ...over,
  });

  it("switches the driver even when no action is waiting", async () => {
    const d = deps("clara", { signal: vi.fn(async () => Promise.reject(new Error("none"))) });
    expect((await handleComputer(post({ type: "take" }), "s1", d)).status).toBe(200);
    expect(d.setDriver).toHaveBeenCalledWith("u1", "s1", "user");
  });

  it("passes actions on only while the person drives", async () => {
    const act = { type: "act", action: { type: "type", text: "hello" } };
    expect((await handleComputer(post(act), "s1", deps("clara"))).status).toBe(409);
    expect((await handleComputer(post(act), "s1", deps("user"))).status).toBe(202);
    expect((await handleComputer(post(act), "s1", deps("user", { user: async () => "u2" }))).status).toBe(404);
    expect((await handleComputer(post(act), "s1", deps("user", { user: async () => null }))).status).toBe(401);
  });

  it("never puts what the person typed in the waiting call's log", async () => {
    const d = deps("user");
    const action = { type: "type", text: "my-password" };
    await handleComputer(post({ type: "act", action }), "s1", d);
    const sent = vi.mocked(d.signal).mock.calls[0]?.[1];
    expect(JSON.stringify(sent)).not.toContain("my-password");
    if (sent?.type !== "act") throw new Error("expected an action");
    expect(JSON.parse(decryptSecret(sent.sealed, personActionAad("u1", "s1"), ring))).toEqual(action);
    expect(() => decryptSecret(sent.sealed, personActionAad("u1", "s2"), ring)).toThrow();
  });
});
