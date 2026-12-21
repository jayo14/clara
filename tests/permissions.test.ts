import { describe, expect, it } from "vitest";
import { classifyCommand, decidePermission, toolTier } from "../agent/lib/permissions";

describe("toolTier", () => {
  it("maps known tools and treats unknown ones as external", () => {
    expect(toolTier("read_file")).toBe("read");
    expect(toolTier("write_file")).toBe("write");
    expect(toolTier("bash")).toBe("execute");
    expect(toolTier("gmail__send")).toBe("external");
  });
});

describe("classifyCommand", () => {
  it.each([
    "ls -la",
    "npm test",
    "git status && git diff",
    "git commit -m 'feat: x'",
    "curl -s https://example.com",
    "python3 make_report.py",
    "rm -rf ./build",
  ])("local: %s", (cmd) => expect(classifyCommand(cmd)).toBe("local"));

  it.each([
    "git push -u origin feat/x",
    "gh pr create --fill",
    "gh api -X POST repos/o/r/issues",
    "npm publish",
    "curl -X POST https://api.example.com/send",
    "curl -d 'a=1' https://example.com",
    "vercel deploy --prod",
    "eve deploy --yes",
    "ssh user@host",
    "rsync -a dist/ user@host:/var/www",
    "docker push img",
    "terraform apply",
  ])("external: %s", (cmd) => expect(classifyCommand(cmd)).toBe("external"));

  it.each([
    "rm -rf /",
    "rm -rf ~",
    "sudo rm -fr /*",
    "mkfs.ext4 /dev/sda1",
    "dd if=/dev/zero of=/dev/sda",
    ":(){ :|:& };:",
    "git push --force origin main",
    "git push origin master -f",
    "shutdown -h now",
  ])("destructive: %s", (cmd) => expect(classifyCommand(cmd)).toBe("destructive"));
});

describe("decidePermission", () => {
  it("denies destructive commands with a reason", () => {
    const decision = decidePermission("bash", { command: "rm -rf /" });
    expect(decision).toMatchObject({ type: "denied" });
  });

  it("asks before external commands", () => {
    expect(decidePermission("bash", { command: "git push origin feat/x" })).toBe("user-approval");
  });

  it("leaves local work and other tools alone", () => {
    expect(decidePermission("bash", { command: "npm test" })).toBeUndefined();
    expect(decidePermission("write_file", { path: "a.md" })).toBeUndefined();
    expect(decidePermission("bash", undefined)).toBeUndefined();
  });
});

describe("codebase workspace tools", () => {
  it("asks before anything that changes GitHub and runs the rest directly", async () => {
    const { decidePermission } = await import("../agent/lib/permissions");
    expect(decidePermission("repo_push", { repo: "a/b" })).toBe("user-approval");
    expect(decidePermission("repo_open_pr", { repo: "a/b", title: "x", body: "" })).toBe("user-approval");
    expect(decidePermission("repo_clone", { repo: "a/b", branch: "clara/x" })).toBeUndefined();
    expect(decidePermission("repo_checks", { repo: "a/b" })).toBeUndefined();
    expect(decidePermission("plan_update", { steps: [] })).toBeUndefined();
  });
});

describe("connector tool approvals", () => {
  it("lets reads and drafts run and holds anything that leaves the account", async () => {
    const { decidePermission } = await import("../agent/lib/permissions");
    expect(decidePermission("gmail__search_threads", {})).toBeUndefined();
    expect(decidePermission("gmail__create_draft", {})).toBeUndefined();
    expect(decidePermission("gmail__send_message", {})).toBe("user-approval");
    expect(decidePermission("calendar__create_event", {})).toBe("user-approval");
    expect(decidePermission("slack__post_message", {})).toBe("user-approval");
    expect(decidePermission("notion__something_new", {})).toBe("user-approval");
    // Not a Clara connector: left to the tool's own policy.
    expect(decidePermission("eve__search", {})).toBeUndefined();
  });
});
