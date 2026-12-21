import { expect, it } from "vitest";
import { parsePatch } from "../apps/web/lib/patch";

it("numbers a hunk's lines as each side has them", () => {
  const [hunk] = parsePatch("@@ -12,3 +12,4 @@ router\n import a\n-old\n+new\n+more\n end\n\\ No newline at end of file");
  expect(hunk?.header).toBe("@@ -12,3 +12,4 @@");
  expect(hunk?.rows.map((r) => `${r.kind} ${r.line} ${r.text}`)).toEqual(["same 12 import a", "remove 13 old", "add 13 new", "add 14 more", "same 15 end"]);
});
