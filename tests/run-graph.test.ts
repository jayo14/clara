import { expect, it } from "vitest";
import { links, plannedRuns, runGraph, timeLeft } from "../apps/web/lib/run-graph";
import type { RunView } from "../apps/web/lib/work-types";

const input = {
  assignments: [
    { id: "scan", title: "Competitor scan", target: "researcher", objective: "Compare" },
    { id: "size", target: "researcher", objective: "Size" },
    { id: "memo", target: "document-analyst", objective: "Write", dependsOn: ["scan", "size"] },
  ],
};
const runs = plannedRuns("call", input, (t) => (t === "researcher" ? "researcher" : "document"));
const opts = { planned: false, waitingForPerson: false, over: false, detail: () => ({ text: "" }) };

it("reads the plan out of the call that asks for it", () => {
  expect(runs.map((r) => [r.title, r.wave])).toEqual([
    ["Competitor scan", 0],
    ["Size", 0],
    ["Memo", 1],
  ]);
  expect(plannedRuns("call", { assignments: [{ id: "a", dependsOn: ["b"] }, { id: "b", dependsOn: ["a"] }] }, () => "clara")).toHaveLength(2);
});

it("draws the batch, then Clara's check and the person's say", () => {
  const graph = runGraph(runs, opts);
  expect(graph.columns.map((c) => c.title)).toEqual(["1 · Gather", "2 · Write", "3 · Check"]);
  expect(graph.columns[0]?.note).toBe("Two at once");
  expect(graph.nodes.map((n) => [n.id, n.column, n.row])).toEqual([["scan", 0, 0], ["size", 0, 2], ["memo", 1, 1], ["clara:check", 2, 1], ["clara:ask", 2, 2]]);
  expect(links(graph.nodes).map((l) => l.key)).toEqual(["scan-memo", "size-memo", "memo-clara:check", "clara:check-clara:ask"]);
});

it("estimates only from jobs that finished", () => {
  const at = (s: number) => new Date(s * 1000).toISOString();
  expect(timeLeft(runs, 0)).toBeUndefined();
  const now: RunView[] = [
    { ...(runs[0] as RunView), status: "completed", startedAt: at(0), finishedAt: at(60) },
    { ...(runs[1] as RunView), status: "running", startedAt: at(40) },
    runs[2] as RunView,
  ];
  expect(timeLeft(now, 60_000)).toBe(40_000 + 60_000);
});
