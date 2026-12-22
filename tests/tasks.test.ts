import { describe, expect, it } from "vitest";
import { recordChat } from "../shared/chats";
import { finishRun, hatStats, listTasks, matchesFilter, recordRuns, runId, runsForSession, startRun, taskProgress, updateTask, verifyRuns } from "../shared/tasks";
import { waitingLabel, settledStatus, startsWork } from "../agent/lib/task-status";
import { addUser, testDb } from "./helpers/db";

const run = (assignmentId: string, target = "researcher") => ({
  assignmentId, target, title: assignmentId, objective: "Do it", dependsOn: [], wave: 0, position: 0, maxToolCalls: 40, maxDurationMs: 600_000,
});
const result = { findings: [], evidence: [], artifacts: [], errors: [] };

describe("task list", () => {
  it("keeps the agent's status and the web client's title in one row, whichever comes first", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    await updateTask(db, "u1", "s1", { status: "planning" });
    await recordChat(db, "u1", "s1", "Fix the webhook");
    await updateTask(db, "u1", "s1", { status: "waiting", waitingFor: "Push to a/b" });
    expect(await listTasks(db, "u1")).toMatchObject([{ title: "Fix the webhook", status: "waiting", waitingFor: "Push to a/b", hats: ["clara"] }]);
  });

  it("never lets another person change a task", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    await addUser(db, "u2");
    await updateTask(db, "u1", "s1", { status: "executing" });
    await updateTask(db, "u2", "s1", { status: "failed" });
    expect((await listTasks(db, "u1"))[0]?.status).toBe("executing");
    expect(await listTasks(db, "u2")).toEqual([]);
  });

  it("reads progress from the plan, then from the agents", () => {
    const step = (status: "done" | "pending" | "skipped") => ({ id: status, title: status, status });
    expect(taskProgress({ steps: [step("done"), step("pending"), step("skipped")] }, [])).toBe(50);
    expect(taskProgress(null, [{ status: "completed" }, { status: "running" }, { status: "waiting" }])).toBe(33);
    expect(taskProgress(null, [])).toBeNull();
  });

  it("counts chats from before statuses as done", () => {
    expect(matchesFilter({ status: null }, "done")).toBe(true);
    expect(matchesFilter({ status: "planning" }, "active")).toBe(true);
    expect(matchesFilter({ status: "waiting" }, "active")).toBe(false);
  });
});

describe("agent runs", () => {
  it("records a batch once, counts retries and verifies only clean first tries", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    await recordRuns(db, "u1", "s1", "c1", [run("scan"), run("deck", "document-analyst")]);
    await recordRuns(db, "u1", "s1", "c1", [run("scan")]); // replay
    await startRun(db, "u1", runId("c1", "scan"));
    await finishRun(db, "u1", runId("c1", "scan"), { status: "completed", summary: "ok", result });
    await finishRun(db, "u1", runId("c1", "deck"), { status: "completed", summary: "ok", result });
    await verifyRuns(db, "u1", "c1", ["deck"]);
    await recordRuns(db, "u1", "s1", "c2", [run("scan")]);
    await finishRun(db, "u1", runId("c2", "scan"), { status: "completed", summary: "ok", result });
    await verifyRuns(db, "u1", "c2", []);
    const rows = await runsForSession(db, "u1", "s1");
    expect(rows.map((r) => [r.id, r.attempt, r.verified])).toEqual([["c1:scan", 1, true], ["c1:deck", 1, false], ["c2:scan", 2, false]]);
    const stats = await hatStats(db, "u1", "researcher");
    expect(stats).toMatchObject({ thisMonth: 2, verifiedPercent: 50, workingOn: null });
    expect(stats.weekly.at(-1)).toBe(2);
    expect(stats.recent).toHaveLength(1);
  });
});

describe("task status", () => {
  it("names what the person has to decide", () => {
    const approval = { request: { kind: "approval", prompt: "Approve?" } };
    expect(waitingLabel({ ...approval, call: { name: "repo_push", input: { repo: "a/b" } } })).toBe("Push to a/b");
    expect(waitingLabel({ ...approval, origin: { call: { name: "repo_open_pr", input: { title: "Fix it" } } } })).toBe("Fix it");
    expect(waitingLabel({ request: { kind: "question", prompt: "Which one?" } })).toBe("Which one?");
    expect(waitingLabel({ request: { kind: "question", prompt: "x".repeat(300) } })).toHaveLength(118);
  });

  it("maps outcomes and tells planning from work", () => {
    expect([settledStatus("completed"), settledStatus("cancelled"), settledStatus("failed")]).toEqual(["completed", "stopped", "failed"]);
    expect([startsWork("bash"), startsWork("plan_update"), startsWork("")]).toEqual([true, false, false]);
  });
});
