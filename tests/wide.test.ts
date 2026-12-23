import { describe, expect, it } from "vitest";
import { answerToResult, toRow, wideApproval, wideAssignments, wideProblems, type WideRunInput } from "../agent/lib/wide";
import { isWide, plannedRuns } from "../apps/web/lib/run-graph";
import { wideCsv, wideItems, wideItemsOf } from "../shared/wide";

const input: WideRunInput = {
  title: "Venues",
  task: "Find the price of {item} in Lagos.",
  items: ["Venia", " venia ", "Cafe One"],
  columns: [{ name: "Price", description: "Day pass price" }],
  target: "researcher",
};
const many = (n: number) => ({ task: "Look at {item} closely", items: Array.from({ length: n }, (_, i) => `v${i}`) });

describe("wide run", () => {
  it("gives each distinct item its own job with the item written in", () => {
    const items = wideItems(input.task, input.items);
    expect(items.map((i) => [i.id, i.objective])).toEqual([
      ["item-1", "Find the price of Venia in Lagos."],
      ["item-2", "Find the price of Cafe One in Lagos."],
    ]);
    expect(wideItems("Check it", ["$& x"])[0]?.objective).toBe("Check it\n\nThe item: $& x");
    expect(wideAssignments(input, items, "c")[1]).toMatchObject({ taskId: "c:item-2", target: "researcher", dependencies: [] });
  });

  it("refuses a list that isn't one, and columns that clash", () => {
    expect(wideProblems(input, wideItems("t", ["a", "A"]))).toHaveLength(1);
    expect(wideProblems({ ...input, columns: [...input.columns, { name: "price", description: "again" }] }, wideItems("t", ["a", "b"]))).toHaveLength(1);
  });

  it("asks before a big one and stops at the session's budget", () => {
    expect(wideApproval(many(10), 0)).toBeUndefined();
    expect(wideApproval(many(11), 0)).toBe("user-approval");
    expect(wideApproval(many(11), 195)).toMatchObject({ type: "denied" });
    expect(wideItemsOf({ items: "x" })).toEqual([]);
  });

  it("puts answers under the asked columns and leaves failures empty", () => {
    const result = { ...answerToResult({ found: true, values: [{ column: "price", value: "₦5,000: day" }], sources: ["https://a.test", "memory"], note: "ok" }), taskId: "", id: "item-1", target: "researcher" as const, timedOut: false, durationMs: 0, started: true };
    expect(toRow("Venia", ["Price", "Hours"], result)).toEqual({ item: "Venia", ok: true, values: { Price: "₦5,000: day", Hours: "unknown" }, sources: ["https://a.test"] });
    expect(toRow("Cafe One", ["Price"], undefined)).toEqual({ item: "Cafe One", ok: false, values: {}, sources: [], problem: "Never ran." });
  });

  it("writes a CSV no spreadsheet will run", () => {
    const csv = wideCsv(["Price"], [{ item: "a,b", ok: true, values: { Price: '=HYPERLINK("x")' }, sources: [] }, { item: "c", ok: true, values: { Price: "-5%" }, sources: [] }]);
    expect(csv.split("\n").slice(1, 3)).toEqual(['"a,b","\'=HYPERLINK(""x"")",,', "c,-5%,,"]);
  });

  it("shows its plan in the run view", () => {
    const runs = plannedRuns("c", many(12), () => "researcher");
    expect(runs).toHaveLength(12);
    expect(isWide(runs)).toBe(true);
  });
});
