import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SPECIALISTS } from "../agent/lib/contracts";

const root = join(import.meta.dirname, "..", "agent", "subagents");

describe("specialist registry", () => {
  it("has a subagent directory for every registered specialist and vice versa", () => {
    const dirs = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
    expect(dirs.sort()).toEqual(Object.keys(SPECIALISTS).sort());
  });

  for (const [name, spec] of Object.entries(SPECIALISTS)) {
    it(`${name}: tool files match the registry exactly`, () => {
      const files = readdirSync(join(root, name, "tools")).map((f) => f.replace(/\.ts$/, ""));
      expect(files.sort()).toEqual([...spec.tools].sort());
    });

    it(`${name}: is hidden from the model and has no default tools or nested agents`, () => {
      const source = readFileSync(join(root, name, "agent.ts"), "utf8");
      expect(source).toMatch(/tool:\s*false/);
      expect(source).toMatch(/defaultTools:\s*false/);
      expect(source).toMatch(/sessionUsage/);
      expect(readdirSync(join(root, name))).not.toContain("subagents");
    });
  }
});
