/* Unified diff hunks, as rows with line numbers. */

export interface PatchRow {
  kind: "add" | "remove" | "same";
  /** The line's number in the new file, or in the old one when it was removed. */
  line: number;
  text: string;
}

export interface Hunk {
  header: string;
  rows: PatchRow[];
}

export function parsePatch(patch: string): Hunk[] {
  const hunks: Hunk[] = [];
  let before = 0;
  let after = 0;
  for (const raw of patch.split("\n")) {
    const head = raw.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (head) {
      before = Number(head[1]);
      after = Number(head[2]);
      hunks.push({ header: head[0], rows: [] });
      continue;
    }
    const rows = hunks.at(-1)?.rows;
    // "\ No newline at end of file" isn't a line of the file.
    if (!rows || raw.startsWith("\\")) continue;
    const text = raw.slice(1);
    if (raw.startsWith("+")) rows.push({ kind: "add", line: after++, text });
    else if (raw.startsWith("-")) rows.push({ kind: "remove", line: before++, text });
    else {
      rows.push({ kind: "same", line: after++, text });
      before++;
    }
  }
  return hunks;
}

export const patchRows = (patch: string): PatchRow[] => parsePatch(patch).flatMap((h) => h.rows);
