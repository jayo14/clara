/**
 * A wide run gives every item in a list its own agent with the same brief, then puts the answers in
 * one table (ADR 0014). Pure, and shared with the web client, which draws the plan before it starts.
 */

export const WIDE_LIMITS = {
  minItems: 2,
  maxItems: 50,
  maxColumns: 12,
  /** A run this wide shows its plan and starts when the person says so. */
  askToStartAt: 11,
  /** Agents per session across all wide runs, second tries included. */
  maxAgentsPerSession: 200,
  maxDurationMs: 8 * 60_000,
  maxToolCalls: 25,
} as const;

export const ITEM_SLOT = "{item}";

export interface WideItem {
  id: string;
  item: string;
  title: string;
  objective: string;
}

/** One job per distinct item. Items that differ only in case or spacing count once. */
export function wideItems(task: string, items: readonly string[]): WideItem[] {
  const seen = new Set<string>();
  const distinct = items.flatMap((raw) => {
    const item = raw.replace(/\s+/g, " ").trim();
    const key = item.toLowerCase();
    if (!item || seen.has(key)) return [];
    seen.add(key);
    return [item];
  });
  const width = String(distinct.length).length;
  return distinct.map((item, i) => ({
    id: `item-${String(i + 1).padStart(width, "0")}`,
    item,
    title: item.length > 40 ? `${item.slice(0, 39)}…` : item,
    objective: task.includes(ITEM_SLOT) ? task.replaceAll(ITEM_SLOT, () => item) : `${task}\n\nThe item: ${item}`,
  }));
}

/** The jobs a pending `wide_run` call asks for, read defensively from what the model wrote. */
export function wideItemsOf(input: unknown): WideItem[] {
  if (!input || typeof input !== "object") return [];
  const { task, items } = input as { task?: unknown; items?: unknown };
  if (typeof task !== "string" || !Array.isArray(items)) return [];
  return wideItems(task, items.filter((i): i is string => typeof i === "string"));
}

export interface WideRow {
  item: string;
  ok: boolean;
  values: Record<string, string>;
  sources: string[];
  /** Why there is no answer, when there isn't one. */
  problem?: string;
}

/** A spreadsheet reads a cell starting with one of these as a formula, and pages can write anything. */
const cell = (value: string) => {
  const safe = /^[=+\-@\t\r]/.test(value) && !/^[+-]?[\d.,]+%?$/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function wideCsv(columns: readonly string[], rows: readonly WideRow[]): string {
  const lines = [["Item", ...columns, "Sources", "Problem"], ...rows.map((r) => [r.item, ...columns.map((c) => r.values[c] ?? ""), r.sources.join(" "), r.problem ?? ""])];
  return `${lines.map((l) => l.map(cell).join(",")).join("\n")}\n`;
}
