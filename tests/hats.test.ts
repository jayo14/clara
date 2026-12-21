import { describe, expect, it } from "vitest";
import { getHatPreferences, HAT_CEILINGS, HATS, hatFor, saveHatPreferences } from "../shared/hats";
import { DELEGATION_LIMITS, SPECIALIST_NAMES } from "../agent/lib/contracts";
import { applyHat } from "../agent/lib/hats";
import { resolveAssignment } from "../agent/lib/policy";
import { addUser, testDb } from "./helpers/db";

const assignment = resolveAssignment({ id: "scan-one", target: "researcher", objective: "Find ten things", expectedOutput: "A list" }, "p");

describe("hats", () => {
  it("matches the specialists and limits the agent enforces", () => {
    for (const hat of HATS) if (hat.target) expect(SPECIALIST_NAMES).toContain(hat.target);
    expect(HAT_CEILINGS.maxToolCalls).toBe(DELEGATION_LIMITS.maxToolCalls);
    expect(HAT_CEILINGS.maxDurationMs).toBe(DELEGATION_LIMITS.maxDurationMs);
    expect(hatFor("document-analyst")).toBe("document");
    expect(hatFor("unknown")).toBe("clara");
  });

  it("only ever lowers an assignment's limits", () => {
    expect(assignment.title).toBe("Scan one");
    const lower = applyHat(assignment, { instructions: "Cite primary sources", maxToolCalls: 10, maxDurationMs: 60_000 });
    expect(lower.budget).toEqual({ maxToolCalls: 10, maxDurationMs: 60_000 });
    expect(lower.constraints.at(-1)).toContain("Cite primary sources");
    expect(applyHat(assignment, { instructions: "", maxToolCalls: 100, maxDurationMs: null })).toEqual(assignment);
  });

  it("saves preferences per person, within the ceilings", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    await addUser(db, "u2");
    await saveHatPreferences(db, "u1", "researcher", { instructions: " Be brief ", maxToolCalls: 9999, maxDurationMs: 1 });
    expect(await getHatPreferences(db, "u1", "researcher")).toEqual({ instructions: "Be brief", maxToolCalls: 100, maxDurationMs: 60_000 });
    expect((await getHatPreferences(db, "u2", "researcher")).maxToolCalls).toBeNull();
    await expect(saveHatPreferences(db, "u1", "designer", { instructions: "", maxToolCalls: null, maxDurationMs: null })).rejects.toThrow();
  });
});
