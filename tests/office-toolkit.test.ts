import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { OFFICE_TOOLKIT_PACKAGES, officeToolkitInstallCommand, prepareOfficeToolkit } from "../agent/lib/office-toolkit";
import { HAS_SANDBOX_SHELL } from "./helpers/sandbox";

describe("office toolkit", () => {
  it.runIf(HAS_SANDBOX_SHELL)("pins every generator and skips cleanly without npm", async () => {
    const cmd = officeToolkitInstallCommand();
    for (const [name, version] of Object.entries(OFFICE_TOOLKIT_PACKAGES)) expect(cmd).toContain(`${name}@${version}`);
    const dir = mkdtempSync(join(tmpdir(), "toolkit-"));
    // No npm on PATH: the command exits 0 without doing anything.
    const out = execFileSync("/bin/sh", ["-c", cmd], { cwd: dir, env: { PATH: "/nonexistent" } }).toString();
    expect(out).toBe("");
  });

  it("never fails the build when the install fails", async () => {
    await expect(prepareOfficeToolkit({ run: async () => ({ exitCode: 1, stderr: "offline" }) })).resolves.toBeUndefined();
  });
});
