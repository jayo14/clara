import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { movesABranch, parseSnapshot, repoName, SNAPSHOT } from "../agent/lib/repo-snapshot";
import { inspectArtifact } from "../shared/artifacts/inspect";
import { recordChat } from "../shared/chats";
import { addDesignItem, applyCanvasEdit, CanvasEditSchema, listDesign, patchDesignItem, removeDesignItem } from "../shared/design";
import { markRepoChange, repoChanges, saveRepoChange } from "../shared/repo-changes";
import { createShare, openShare, revokeShares } from "../shared/share";
import { addUser, testDb } from "./helpers/db";
import { HAS_SANDBOX_SHELL } from "./helpers/sandbox";

describe("the code view", () => {
  it.runIf(HAS_SANDBOX_SHELL)("reads a branch's commits and diff from a real repository", async () => {
    const root = mkdtempSync(join(tmpdir(), "clara-snapshot-"));
    try {
      const git = (cwd: string, ...args: string[]) =>
        execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "init.defaultBranch=main", "-c", "commit.gpgsign=false", ...args], { cwd, stdio: "pipe" });
      const origin = join(root, "origin");
      mkdirSync(origin);
      git(origin, "init");
      writeFileSync(join(origin, "retry.ts"), "one\ntwo\n");
      git(origin, "add", ".");
      git(origin, "commit", "-m", "start");
      mkdirSync(join(root, "repos/acme"), { recursive: true });
      git(root, "clone", origin, "repos/acme/shop");
      const work = join(root, "repos/acme/shop");
      git(work, "checkout", "-b", "fix/retry");
      writeFileSync(join(work, "retry.ts"), "one\nthree\nfour\n");
      writeFileSync(join(work, "ünï code.ts"), "new\n");
      git(work, "add", ".");
      git(work, "commit", "-m", "fix: auth on retry");
      const snapshot = parseSnapshot(execFileSync("sh", ["-c", SNAPSHOT], { cwd: root, encoding: "utf8" }));
      expect(snapshot).toMatchObject({ repo: "acme/shop", branch: "fix/retry", base: "main", commits: [{ message: "fix: auth on retry" }] });
      expect(snapshot?.files.map((f) => [f.path, f.additions, f.deletions])).toEqual([["retry.ts", 2, 1], ["ünï code.ts", 1, 0]]);
      expect(snapshot?.files[0]?.patch).toMatch(/^@@ .*\n one\n-two\n\+three\n\+four$/);

      const db = await testDb();
      await addUser(db, "u1");
      await saveRepoChange(db, "u1", "s1", snapshot!);
      await markRepoChange(db, "u1", "s1", "acme/shop", { pushedHead: snapshot!.head });
      expect((await repoChanges(db, "u1", "s1"))[0]).toMatchObject({ branch: "fix/retry", pushedHead: snapshot!.head });
      expect(await repoChanges(db, "u2", "s1")).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("looks again only after commands that move a branch", () => {
    expect(["git commit -m x", "cd repos/a/b && git -C . merge x"].map(movesABranch)).toEqual([true, true]);
    expect(["git status", "npm test", "echo commit"].map(movesABranch)).toEqual([false, false, false]);
    expect(repoName("https://github.com/acme/shop")).toBe("acme/shop");
  });
});

describe("the design canvas", () => {
  const frame = { kind: "frame" as const, name: "Home", x: 0, y: 0, width: 1440, height: 900, html: "<p>Hi</p>" };

  it("lets the person move frames and comment, and Clara answer", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    const home = await addDesignItem(db, "u1", "s1", frame);
    await applyCanvasEdit(db, "u1", "s1", CanvasEditSchema.parse({ type: "move", id: home.id, x: 10, y: 20 }));
    const comment = await applyCanvasEdit(db, "u1", "s1", CanvasEditSchema.parse({ type: "comment", frameId: home.id, x: 5, y: 5, text: "Bigger" }));
    await addDesignItem(db, "u1", "s1", { kind: "comment", frameId: home.id, x: 5, y: 5, text: "Done", author: "clara", replyTo: comment!.id });
    const items = await listDesign(db, "u1", "s1");
    expect(items[0]?.data).toEqual({ ...frame, x: 10, y: 20 });
    expect(items).toHaveLength(3);
    await removeDesignItem(db, "u1", "s1", home.id);
    expect(await listDesign(db, "u1", "s1")).toEqual([]);
  });

  it("keeps canvases private and never takes HTML from the browser", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    await addUser(db, "u2");
    const home = await addDesignItem(db, "u1", "s1", frame);
    expect(await patchDesignItem(db, "u2", "s1", home.id, { x: 99 })).toBeNull();
    expect(await removeDesignItem(db, "u2", "s1", home.id)).toBe(false);
    expect(CanvasEditSchema.safeParse({ type: "resize", id: home.id, x: 0, y: 0, width: 1, height: 9 }).success).toBe(false);
  });
});

describe("share links", () => {
  it("open one thing until they expire or are turned off", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    await addUser(db, "u2");
    await recordChat(db, "u1", "s1", "Design");
    expect(await createShare(db, "u2", "design", "s1")).toBeNull();
    const share = await createShare(db, "u1", "design", "s1");
    expect(await openShare(db, share!.token)).toEqual({ ownerId: "u1", kind: "design", targetId: "s1" });
    expect(await openShare(db, "guess")).toBeNull();
    expect(await openShare(db, share!.token, new Date(share!.expiresAt.getTime() + 1))).toBeNull();
    await revokeShares(db, "u1", "design", "s1");
    expect(await openShare(db, share!.token)).toBeNull();
  });
});

describe("what previews show", () => {
  const types = (main: string) => strToU8(`<Types><Override ContentType="${main}"/></Types>`);

  it("reads a document's tables in place", async () => {
    const cell = (t: string) => `<w:tc><w:p><w:r><w:t>${t}</w:t></w:r></w:p></w:tc>`;
    const doc = `<w:document><w:p><w:r><w:t>Intro</w:t></w:r></w:p><w:tbl><w:tr>${cell("Gateway")}${cell("Fee")}</w:tr><w:tr>${cell("A")}${cell("1.5%")}</w:tr></w:tbl><w:p><w:r><w:t>After</w:t></w:r></w:p></w:document>`;
    const bytes = zipSync({ "[Content_Types].xml": types("application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"), "word/document.xml": strToU8(doc) });
    expect((await inspectArtifact("a.docx", bytes)).inspection).toMatchObject({
      paragraphs: [{ text: "Intro" }, { text: "After" }],
      tables: 1,
      tableData: [{ after: 0, rows: [["Gateway", "Fee"], ["A", "1.5%"]] }],
    });
  });

  it("reads a deck's notes and first chart", async () => {
    const pt = (i: number, v: string) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`;
    const bytes = zipSync({
      "[Content_Types].xml": types("application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"),
      "ppt/presentation.xml": strToU8('<p:sldIdLst><p:sldId id="1" r:id="r1"/></p:sldIdLst>'),
      "ppt/_rels/presentation.xml.rels": strToU8('<Relationship Id="r1" Target="slides/slide1.xml"/>'),
      "ppt/slides/slide1.xml": strToU8("<p:sp><a:p><a:t>Growth</a:t></a:p></p:sp>"),
      "ppt/slides/_rels/slide1.xml.rels": strToU8(
        '<Relationship Id="a" Type="x/relationships/notesSlide" Target="../notesSlides/notesSlide1.xml"/><Relationship Id="b" Type="x/relationships/chart" Target="../charts/chart1.xml"/>',
      ),
      "ppt/notesSlides/notesSlide1.xml": strToU8('<p:sp><p:ph type="body"/><a:p><a:t>Open with the cost.</a:t></a:p></p:sp><p:sp><p:ph type="sldNum"/><a:p><a:t>1</a:t></a:p></p:sp>'),
      "ppt/charts/chart1.xml": strToU8(
        `<c:chart><c:title><a:t>Schools</a:t></c:title><c:ser><c:cat>${pt(0, "2024")}${pt(1, "2025")}</c:cat><c:val>${pt(0, "4")}${pt(1, "9")}</c:val></c:ser></c:chart>`,
      ),
    });
    const { inspection } = await inspectArtifact("a.pptx", bytes);
    expect(inspection.kind === "pptx" && inspection.slides[0]).toMatchObject({ title: "Growth", notes: "Open with the cost.", chart: { title: "Schools", labels: ["2024", "2025"], values: [4, 9] } });
  });
});
