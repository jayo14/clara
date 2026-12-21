import { strToU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { ArtifactRejected } from "../shared/artifacts/inspect";
import { artifactVersions, getArtifact, listArtifacts, publishArtifact, storageKeyFor } from "../shared/artifacts/registry";
import { artifactStoreFor, PostgresBytesStore, readAll, VercelBlobStore } from "../shared/artifacts/store";
import { addUser, testDb } from "./helpers/db";
import { sampleDocx, samplePdf } from "./helpers/office";

describe("artifact registry", () => {
  it("stores, versions and dedupes by content", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    const store = new PostgresBytesStore(db);
    const v1 = await publishArtifact(db, store, { ownerId: "u1", sessionId: "s1", name: "outputs/report.pdf", bytes: await samplePdf(1) });
    expect(v1).toMatchObject({ created: true, artifact: { name: "report.pdf", version: 1, format: "pdf", storage: "db" } });
    const again = await publishArtifact(db, store, { ownerId: "u1", sessionId: "s1", name: "report.pdf", bytes: await samplePdf(1) });
    // pdf-lib stamps no dates when none are set, so the bytes match.
    expect(again.created).toBe(false);
    expect(again.artifact.id).toBe(v1.artifact.id);
    const v2 = await publishArtifact(db, store, { ownerId: "u1", sessionId: "s1", name: "report.pdf", bytes: await samplePdf(4) });
    expect(v2.artifact.version).toBe(2);
    expect((v2.artifact.inspection as { pageCount: number }).pageCount).toBe(4);

    const stream = await store.get(v2.artifact.storageKey);
    expect(stream).not.toBeNull();
    const bytes = await readAll(stream as ReadableStream<Uint8Array>);
    expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe("%PDF-");
    expect((await artifactVersions(db, v2.artifact)).map((a) => a.version)).toEqual([2, 1]);
  });

  it("only shows an owner their own artifacts", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    await addUser(db, "u2");
    const store = new PostgresBytesStore(db);
    const { artifact } = await publishArtifact(db, store, { ownerId: "u1", sessionId: "s1", name: "a.docx", bytes: await sampleDocx() });
    await publishArtifact(db, store, { ownerId: "u2", sessionId: "s2", name: "b.md", bytes: strToU8("# B") });
    expect(await getArtifact(db, "u2", artifact.id)).toBeUndefined();
    expect((await getArtifact(db, "u1", artifact.id))?.name).toBe("a.docx");
    expect((await listArtifacts(db, "u1")).map((a) => a.name)).toEqual(["a.docx"]);
    // A different user can't add versions into someone else's session.
    await expect(publishArtifact(db, store, { ownerId: "u2", sessionId: "s1", name: "a.docx", bytes: strToU8("x") })).rejects.toThrow();
    await expect(publishArtifact(db, store, { ownerId: "u2", sessionId: "s1", name: "other.md", bytes: strToU8("x") })).rejects.toThrow(/someone else/);
  });

  it("lists the latest version per name when asked", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    const store = new PostgresBytesStore(db);
    await publishArtifact(db, store, { ownerId: "u1", sessionId: "s1", name: "n.md", bytes: strToU8("one") });
    await publishArtifact(db, store, { ownerId: "u1", sessionId: "s1", name: "n.md", bytes: strToU8("two") });
    const latest = await listArtifacts(db, "u1", { sessionId: "s1", latestOnly: true });
    expect(latest.map((a) => a.version)).toEqual([2]);
  });

  it("refuses fake files and stores nothing for them", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    const store = new PostgresBytesStore(db);
    await expect(publishArtifact(db, store, { ownerId: "u1", sessionId: "s1", name: "deck.pptx", bytes: strToU8("# outline") })).rejects.toBeInstanceOf(ArtifactRejected);
    expect(await listArtifacts(db, "u1")).toEqual([]);
  });

  it("picks Vercel Blob when configured and refuses the DB fallback on Vercel", async () => {
    const db = await testDb();
    expect(artifactStoreFor(db, { BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_x" })).toBeInstanceOf(VercelBlobStore);
    expect(artifactStoreFor(db, {})).toBeInstanceOf(PostgresBytesStore);
    expect(() => artifactStoreFor(db, { VERCEL: "1" })).toThrow(/BLOB_READ_WRITE_TOKEN/);
  });

  it("builds storage keys that can't escape their folder", () => {
    expect(storageKeyFor(null, "s/../x", "id1", "a b.pdf")).toBe("artifacts/local/s%2F..%2Fx/id1/a+b.pdf");
  });
});
