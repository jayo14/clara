import type { ConversationAgentSession } from "eve/client";
import type { EveMessage, EveToolPart, Interaction } from "eve/react";
import { wideItemsOf } from "../../../shared/wide";
import type { ChangeView, RunView } from "./work-types";

/* Reads tool calls and requests into the short lines the task screens show. Pure. */

export interface CallLine {
  callId: string;
  /** What kind of step it was, such as Read or Bash. */
  verb: string;
  /** What it worked on: a path, a command, a query. */
  target: string;
  /** How it came out, such as "48 lines" or "41 passed". */
  note: string;
  /** The end of a command's output. */
  output: string[];
  state: "working" | "done" | "failed" | "waiting";
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown, key: string): string => (isRecord(v) && typeof v[key] === "string" ? (v[key] as string) : "");
const number = (v: unknown, key: string): number | undefined => (isRecord(v) && typeof v[key] === "number" ? (v[key] as number) : undefined);
const plural = (n: number, one: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : `${one}s`}`;

/** A sandbox path as the repository names it: `repos/acme/app/src/a.ts` is `src/a.ts`. */
export function shortPath(path: string): string {
  return path.replace(/^\/?(workspace\/)?(\.\/)?/, "").replace(/^repos\/[^/]+\/[^/]+\//, "");
}

/** Lines an edit adds and removes, ignoring the unchanged lines around it. */
export function editCounts(input: unknown): { added: number; removed: number } {
  const edits = isRecord(input) && Array.isArray(input.edits) ? input.edits : [];
  let added = 0;
  let removed = 0;
  for (const edit of edits) {
    const before = text(edit, "oldText").split("\n");
    const after = text(edit, "newText").split("\n");
    while (before.length > 0 && after.length > 0 && before[0] === after[0]) {
      before.shift();
      after.shift();
    }
    while (before.length > 0 && after.length > 0 && before.at(-1) === after.at(-1)) {
      before.pop();
      after.pop();
    }
    added += after.length;
    removed += before.length;
  }
  return { added, removed };
}

/** What a test runner reported, or null when the output isn't from one. */
export function testSummary(output: string): { passed: number; failed: number } | null {
  const plain = stripAnsi(output);
  const line = plain
    .split("\n")
    .reverse()
    .find((l) => /\b\d+\s+(passed|failed|passing|failing)\b/.test(l));
  if (!line) return null;
  const passed = line.match(/(\d+)\s+pass(?:ed|ing)/)?.[1] ?? plain.match(/(\d+)\s+passing/)?.[1];
  const failed = line.match(/(\d+)\s+fail(?:ed|ing)/)?.[1] ?? plain.match(/(\d+)\s+failing/)?.[1];
  return { passed: Number(passed ?? 0), failed: Number(failed ?? 0) };
}

export function stripAnsi(output: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: terminal colour codes start with ESC
  return output.replace(/\u001b\[[0-9;]*[A-Za-z]/g, "");
}

const VERBS: Record<string, string> = {
  read_file: "Read",
  edit_file: "Edit",
  write_file: "Write",
  bash: "Bash",
  grep: "Search",
  glob: "Find",
  web_fetch: "Fetch",
  web_search: "Search",
  search_web: "Search",
  repo_clone: "Clone",
  repo_push: "Push",
  repo_open_pr: "Pull request",
  repo_checks: "Checks",
  repo_comment: "Comment",
  publish_artifact: "Deliver",
  canvas: "Draw",
  computer: "Browse",
  local_files: "Read",
  local_write: "Write",
  local_run: "Run",
  local_git: "Git",
  local_shell: "Run",
  local_screen: "Use",
};

/** A shell command, or the argv of one the person allowed in advance. */
function commandLine(input: unknown): string {
  const argv = isRecord(input) && Array.isArray(input.argv) ? input.argv.join(" ") : "";
  return text(input, "command") || argv;
}

/** One tool call as a line, or null for calls that are only bookkeeping. */
export function callLine(part: EveToolPart): CallLine | null {
  if (part.kind === "control" || part.hidden || part.name === "plan_update" || part.name.startsWith("eve__")) return null;
  const { input, output } = part;
  const state: CallLine["state"] =
    part.state === "approval" || part.state === "blocked"
      ? "waiting"
      : part.state === "failed" || part.state === "rejected" || part.state === "cancelled"
        ? "failed"
        : part.state === "completed"
          ? "done"
          : "working";
  const line = { callId: part.callId, verb: VERBS[part.name] ?? part.label, target: "", note: "", output: [] as string[], state };
  switch (part.name) {
    case "read_file": {
      const lines = number(output, "totalLines");
      return { ...line, target: shortPath(text(input, "filePath")), note: lines === undefined ? "" : plural(lines, "line") };
    }
    case "edit_file": {
      const { added, removed } = editCounts(input);
      return { ...line, target: shortPath(text(input, "path")), note: added + removed > 0 ? `+${added} −${removed}` : "" };
    }
    case "write_file": {
      const content = text(input, "content");
      return { ...line, target: shortPath(text(input, "filePath")), note: content ? plural(content.replace(/\n$/, "").split("\n").length, "line") : "" };
    }
    case "bash":
    case "local_shell":
    case "local_run": {
      const all = stripAnsi(`${text(output, "stdout")}\n${text(output, "stderr")}`).trim();
      const tests = testSummary(all);
      const exit = number(output, "exitCode");
      return {
        ...line,
        target: commandLine(input).replace(/^cd\s+\S+\s*&&\s*/, "").split("\n")[0] ?? "",
        note: tests ? (tests.failed > 0 ? `${tests.failed} failed` : `${tests.passed} passed`) : exit ? `exit ${exit}` : "",
        output: all.split("\n").filter((l) => l.trim()).slice(-3),
        state: state === "done" && exit ? "failed" : state,
      };
    }
    case "web_fetch":
      return { ...line, target: text(input, "url").replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") };
    case "web_search":
    case "search_web":
      return { ...line, target: text(input, "query") };
    case "grep":
    case "glob":
      return { ...line, target: text(input, "pattern") };
    case "computer":
    case "local_screen":
      return { ...line, target: text(input, "step"), note: isRecord(output) && output.ok === false ? text(output, "error") : "" };
    case "canvas":
      return text(input, "action") === "list" ? null : { ...line, target: text(output, "name") || text(input, "name") || text(input, "text") };
    case "publish_artifact":
      return { ...line, target: text(output, "name") || shortPath(text(input, "path")) };
    case "repo_open_pr":
      return { ...line, target: text(input, "title") };
    default:
      return { ...line, target: text(input, "repo") || text(input, "path") || text(input, "action") };
  }
}

export function toolParts(messages: readonly EveMessage[]): EveToolPart[] {
  return messages.flatMap((m) => m.parts.filter((p): p is EveToolPart => p.type === "tool"));
}

export function callLines(messages: readonly EveMessage[]): CallLine[] {
  return toolParts(messages).flatMap((p) => callLine(p) ?? []);
}

/** The conversation behind one run. Its first message is the brief, which names the assignment. */
export function messagesOfRun(agents: Readonly<Record<string, ConversationAgentSession>>, run: Pick<RunView, "callId" | "assignmentId">): readonly EveMessage[] {
  const heading = `# Assignment ${run.callId}:${run.assignmentId}`;
  for (const { observation } of Object.values(agents)) {
    if (observation.status === "not-followed") continue;
    const brief = observation.conversation.messages.find((m) => m.role === "user");
    if (brief?.parts.some((p) => p.type === "text" && p.text.split("\n").includes(heading))) return observation.conversation.messages;
  }
  return [];
}

export interface Ask {
  title: string;
  /** What will happen, shown as a command when `command` is set. */
  detail: string;
  command: boolean;
  /** Which screen shows what is being asked about. */
  review?: "code" | "run" | "computer";
}

/** An approval in the words of the screen that shows it. */
export function describeAsk(ask: Pick<Interaction, "request" | "call">, changes: readonly Pick<ChangeView, "repo" | "branch">[]): Ask {
  const input = ask.call?.input;
  const repo = text(input, "repo").replace(/^https?:\/\/github\.com\//, "").replace(/\.git$/, "");
  const branch = changes.find((c) => c.repo.toLowerCase() === repo.toLowerCase())?.branch;
  const external = { title: "Approve this external action?", command: true };
  switch (ask.call?.name) {
    case "repo_push":
      return { ...external, detail: `git push origin ${branch ?? "HEAD"}`, review: "code" };
    case "repo_open_pr":
      return { ...external, detail: `Open a pull request: ${text(input, "title")}`, review: "code" };
    case "repo_comment":
      return { ...external, detail: `Comment on ${repo}: ${text(input, "body")}` };
    case "bash":
      return { title: "Run this command?", detail: commandLine(input), command: true };
    case "local_run":
    case "local_shell":
      return { title: "Run this on your computer?", detail: commandLine(input), command: true };
    case "local_screen": {
      if (text(input, "action") !== "start") return { title: "Approve this step on your computer?", detail: `${text(input, "description") || text(input, "step")}. It can't be undone from here.`, command: false };
      const apps = isRecord(input) && Array.isArray(input.apps) ? input.apps.join(", ") : "";
      return { title: "Let Clara use your computer?", detail: `${text(input, "goal")}. She'll see and use ${apps} for up to ${plural(number(input, "minutes") ?? 15, "minute")}. Move your mouse to interrupt her.`, command: false };
    }
    case "delegate": {
      const jobs = isRecord(input) && Array.isArray(input.assignments) ? input.assignments.length : 0;
      return { title: "Start this run?", detail: jobs > 0 ? `${plural(jobs, "job")}. Look over the plan first if you like.` : ask.request.prompt, command: false, review: "run" };
    }
    case "wide_run": {
      const jobs = wideItemsOf(input).length;
      return { title: "Start this wide run?", detail: `${plural(jobs, "agent")}, one for each item. Look over the list first if you like.`, command: false, review: "run" };
    }
    case "computer":
      return { title: text(input, "action") === "press" ? "Approve this step?" : "Approve this click?", detail: `${text(input, "description") || text(input, "step")}. It can't be undone from here.`, command: false, review: "computer" };
    default:
      return { title: ask.request.title ?? "Approve this action?", detail: ask.request.prompt, command: false };
  }
}

const COMMENT = /^Comment on ([^:\n]{1,80}): ([\s\S]+)$/;

/** A comment the person left on part of the work reaches Clara as a message in this form. */
export const commentMessage = (on: string, body: string) => `Comment on ${on.replace(/[:\n]+/g, " ").slice(0, 80)}: ${body}`;

export function parseComment(message: string): { on: string; body: string } | null {
  const m = message.match(COMMENT);
  return m ? { on: m[1] as string, body: m[2] as string } : null;
}
