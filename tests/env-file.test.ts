import { expect, it } from "vitest";
// @ts-expect-error plain JavaScript, so setup runs without a build
import { addMissing, readEnv } from "../scripts/env-file.mjs";

it("adds what is missing, fills what is empty, and never changes a setting", () => {
  const { text, added } = addMissing("# mine\nA=1\nB=\nC='x y'", { A: "2", B: "$& two", C: "z", D: "3" });
  expect(added).toEqual(["B", "D"]);
  expect(text).toBe("# mine\nA=1\nB=$& two\nC='x y'\nD=3\n");
  expect(readEnv(text)).toEqual({ A: "1", B: "$& two", C: "x y", D: "3" });
});
