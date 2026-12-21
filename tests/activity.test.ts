import type { EveToolPart } from "eve/react";
import { describe, expect, it } from "vitest";
import { callLine, commentMessage, describeAsk, editCounts, parseComment, shortPath, testSummary } from "../apps/web/lib/activity";

const part = (name: string, input: unknown, output?: unknown, state = "completed") =>
  ({ type: "tool", callId: "c1", stepIndex: 0, kind: "tool", name, label: name, state, input, output }) as unknown as EveToolPart;

describe("tool call lines", () => {
  it("names files as the repository does", () => {
    expect(shortPath("/workspace/repos/acme/app/src/a.ts")).toBe("src/a.ts");
    expect(shortPath("outputs/report.docx")).toBe("outputs/report.docx");
  });

  it("shows how much was read and changed", () => {
    expect(callLine(part("read_file", { filePath: "repos/a/b/webhooks/retry.ts" }, { totalLines: 48 }))).toMatchObject({ verb: "Read", target: "webhooks/retry.ts", note: "48 lines" });
    expect(editCounts({ edits: [{ oldText: "a\nb\nc", newText: "a\nx\ny\nc" }] })).toEqual({ added: 2, removed: 1 });
  });

  it("reads test results from a command", () => {
    const stdout = "PASS tests/policy.test.ts\n\u001b[32mTests: 41 passed, 41 total\u001b[0m\n";
    expect(callLine(part("bash", { command: "cd repos/a/b && npm test" }, { exitCode: 0, stdout, stderr: "" }))).toMatchObject({ target: "npm test", note: "41 passed", state: "done" });
    expect(testSummary("Tests  2 failed | 39 passed (41)")).toEqual({ passed: 39, failed: 2 });
    expect(testSummary("compiled")).toBeNull();
  });

  it("marks a command that failed or waits", () => {
    expect(callLine(part("bash", { command: "ls x" }, { exitCode: 2, stdout: "", stderr: "no" }))).toMatchObject({ note: "exit 2", state: "failed" });
    expect(callLine(part("repo_push", { repo: "a/b" }, undefined, "approval"))?.state).toBe("waiting");
    expect(callLine(part("plan_update", {}))).toBeNull();
  });
});

describe("approvals", () => {
  const asked = (name: string, input: Record<string, string>) => ({ request: { kind: "approval" as const, prompt: "Allow it?" }, call: { callId: "c", name, input } });

  it("shows the push as the command it runs", () => {
    expect(describeAsk(asked("repo_push", { repo: "Acme/App" }), [{ repo: "acme/app", branch: "fix/x" }])).toMatchObject({ detail: "git push origin fix/x", review: "code" });
  });

  it("falls back to the request's own words", () => {
    expect(describeAsk(asked("gmail__send", {}), []).detail).toBe("Allow it?");
  });
});

it("carries comments through a message", () => {
  expect(parseComment(commentMessage("Pricing", "Add payout fees?"))).toEqual({ on: "Pricing", body: "Add payout fees?" });
  expect(parseComment("Comment on this please")).toBeNull();
});
