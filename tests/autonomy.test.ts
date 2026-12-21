import { describe, expect, it } from "vitest";
import { applyAutonomy, autonomyTier } from "../agent/lib/autonomy";
import { decidePermission } from "../agent/lib/permissions";
import { AUTONOMY_LEVELS, getAutonomy, isAutonomyLevel, setAutonomy, type AutonomyLevel } from "../shared/autonomy";
import { addUser, testDb } from "./helpers/db";

const decide = (tool: string, input: unknown, level: AutonomyLevel) => applyAutonomy(decidePermission(tool, input), tool, level);

describe("applyAutonomy", () => {
  it("leaves the defaults alone at the autonomous level", () => {
    expect(decide("bash", { command: "npm test" }, "autonomous")).toBeUndefined();
    expect(decide("write_file", { path: "a" }, "autonomous")).toBeUndefined();
    expect(decide("repo_push", {}, "autonomous")).toBe("user-approval");
  });

  it("asks before commands when cautious and before every change when supervised", () => {
    expect(decide("bash", { command: "ls" }, "cautious")).toBe("user-approval");
    expect(decide("write_file", { path: "a" }, "cautious")).toBeUndefined();
    expect(decide("write_file", { path: "a" }, "supervised")).toBe("user-approval");
    expect(decide("edit_file", { path: "a" }, "supervised")).toBe("user-approval");
    expect(decide("repo_clone", {}, "supervised")).toBe("user-approval");
    expect(decide("gmail__create_draft", {}, "supervised")).toBe("user-approval");
    expect(decide("read_file", { path: "a" }, "supervised")).toBeUndefined();
    expect(decide("gmail__search_threads", {}, "supervised")).toBeUndefined();
  });

  it("never loosens a denial or an external approval", () => {
    for (const level of AUTONOMY_LEVELS) {
      expect(decide("bash", { command: "rm -rf /" }, level)).toMatchObject({ type: "denied" });
      expect(decide("gmail__send_message", {}, level)).toBe("user-approval");
      expect(decide("bash", { command: "git push origin feat" }, level)).toBe("user-approval");
    }
  });

  it("doesn't ask for Clara's own bookkeeping", () => {
    for (const tool of ["plan_update", "capabilities", "delegate", "publish_artifact", "memory__remember", "memory__forget", "memory__search"]) {
      expect(applyAutonomy(undefined, tool, "supervised")).toBeUndefined();
    }
  });

  it("counts connector drafts as writes", () => {
    expect(autonomyTier("gmail__create_draft")).toBe("write");
    expect(autonomyTier("drive__search_files")).toBe("read");
  });
});

describe("autonomy settings", { timeout: 20_000 }, () => {
  it("defaults to autonomous and stores each user's level separately", async () => {
    const db = await testDb();
    await addUser(db, "ada");
    await addUser(db, "bob");
    expect(await getAutonomy(db, "ada")).toBe("autonomous");
    await setAutonomy(db, "ada", "supervised");
    expect(await getAutonomy(db, "ada")).toBe("supervised");
    expect(await getAutonomy(db, "bob")).toBe("autonomous");
    await expect(setAutonomy(db, "bob", "yolo" as AutonomyLevel)).rejects.toThrow();
    expect(isAutonomyLevel("cautious")).toBe(true);
  });
});
