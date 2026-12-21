import { strToU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { artifactOwner, checkSandboxPath, type PublishDeps, publishFromSandbox, rootSessionId } from "../agent/lib/artifacts";
import { publishArtifact } from "../shared/artifacts/registry";
import { PostgresBytesStore } from "../shared/artifacts/store";
import { addUser, testDb } from "./helpers/db";
import { samplePptx } from "./helpers/office";

async function deps(files: Record<string, Uint8Array>): Promise<PublishDeps> {
  const db = await testDb();
  await addUser(db, "u1");
  const store = new PostgresBytesStore(db);
  return {
    fileSize: async (p) => files[p]?.byteLength ?? null,
    readFile: async (p) => files[p] ?? null,
    publish: (i) => publishArtifact(db, store, { ownerId: "u1", sessionId: "root", ...i }),
  };
}

describe("publish_artifact", { timeout: 20_000 }, () => {
  it("publishes a real deck and returns a compact inspection", async () => {
    const d = await deps({ "outputs/pitch.pptx": await samplePptx() });
    const r = await publishFromSandbox(d, { path: "outputs/pitch.pptx", name: "Clara pitch.pptx" });
    if (!r.ok) throw new Error(r.error);
    expect(r).toMatchObject({ name: "Clara pitch.pptx", version: 1, created: true, format: "pptx" });
    expect(r.url).toBe(`/artifacts/${r.artifactId}`);
    expect(r.summary).toMatchObject({ slideCount: 2 });
  });

  it("refuses a Markdown outline posing as a deck", async () => {
    const d = await deps({ "outputs/deck.pptx": strToU8("# Slide 1\n- point") });
    expect(await publishFromSandbox(d, { path: "outputs/deck.pptx" })).toMatchObject({ ok: false, code: "NOT_A_PACKAGE" });
  });

  it("checks paths and existence before reading", async () => {
    const d = await deps({});
    expect(await publishFromSandbox(d, { path: "/etc/passwd" })).toMatchObject({ ok: false, code: "BAD_PATH" });
    expect(await publishFromSandbox(d, { path: "outputs/../../x.pdf" })).toMatchObject({ ok: false, code: "BAD_PATH" });
    expect(await publishFromSandbox(d, { path: "outputs/missing.pdf" })).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(checkSandboxPath("outputs/a.docx")).toBeUndefined();
  });

  it("owns artifacts by the web user and files them under the root session", () => {
    const session = (auth: unknown, parent?: unknown) => ({ session: { id: "child", auth: { current: auth }, parent } }) as never;
    expect(artifactOwner(session({ principalType: "user", authenticator: "clara-web", principalId: "u1" }))).toBe("u1");
    expect(artifactOwner(session({ principalType: "user", authenticator: "local-dev", principalId: "dev" }))).toBeNull();
    expect(artifactOwner(session(null))).toBeNull();
    expect(rootSessionId(session(null, { rootSessionId: "root", sessionId: "p" }))).toBe("root");
    expect(rootSessionId(session(null))).toBe("child");
  });
});

describe("reconcileDeliveries", () => {
  it("flags deliverables a specialist claimed but never published", async () => {
    const { reconcileDeliveries } = await import("../agent/lib/deliveries");
    const files = [
      { artifactId: "a1", name: "Q3 report.docx", version: 1, format: "docx", url: "/artifacts/a1", sourcePath: "outputs/q3.docx", warnings: [] },
    ];
    const r = reconcileDeliveries(
      [
        { id: "write", artifacts: ["outputs/q3.docx", "/workspace/outputs/q3.docx", "outputs/chart.png", "https://example.com/source"] },
        { id: "deck", artifacts: ["outputs/pitch.pptx", "/artifacts/a1"] },
      ],
      files,
    );
    expect(r.unpublished).toEqual([{ assignment: "deck", claim: "outputs/pitch.pptx" }]);
    expect(r.files).toHaveLength(1);
  });
});
