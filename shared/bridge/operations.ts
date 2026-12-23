import { z } from "zod";

/**
 * What Clara can ask a paired computer to do, and what it answers (ADR 0011). Shared by the server
 * and the bridge app, so both validate the same shapes. The bridge decides on its own grants
 * whether to run an operation; nothing here grants. No Node APIs: workflow tools import this file.
 */

/** A granted folder is named by the label the person gave it, never by a raw path from the model. */
const root = z.string().min(1).max(64).regex(/^[A-Za-z0-9._-]+$/, "a granted folder's name");
/** A path relative to the granted folder. The bridge resolves it and refuses anything outside. */
const relPath = z.string().max(1024);

const screenSession = z.string().min(1).max(200);
export const appName = z.string().trim().min(1).max(80);

/** A point in the last picture Clara saw, in that picture's pixels. */
const at = { x: z.number().min(0).max(10_000), y: z.number().min(0).max(10_000) };

export const SCREEN_KEYS = ["enter", "tab", "escape", "backspace", "delete", "space", "up", "down", "left", "right", "home", "end", "pageup", "pagedown"] as const;
/** One key, with modifiers in front: "enter", "mod+s", "shift+tab". "mod" is Command on a Mac and Ctrl elsewhere. */
export const KeyCombo = z.string().max(40).regex(new RegExp(`^((mod|ctrl|alt|shift)\\+){0,3}([a-z0-9]|f([1-9]|1[0-2])|${SCREEN_KEYS.join("|")})$`), 'a key such as "enter" or "mod+s"');

export const ScreenInput = z.discriminatedUnion("type", [
  z.object({ type: z.literal("click"), ...at, button: z.enum(["left", "right"]).default("left"), count: z.union([z.literal(1), z.literal(2)]).default(1) }),
  z.object({ type: z.literal("drag"), ...at, toX: z.number().min(0).max(10_000), toY: z.number().min(0).max(10_000) }),
  z.object({ type: z.literal("type"), text: z.string().min(1).max(5000) }),
  z.object({ type: z.literal("key"), key: KeyCombo }),
  z.object({ type: z.literal("scroll"), ...at, direction: z.enum(["up", "down"]), amount: z.number().int().min(1).max(20).default(5) }),
]);
export type ScreenInput = z.infer<typeof ScreenInput>;

export const BridgeOperation = z.discriminatedUnion("op", [
  z.object({ op: z.literal("fs.list"), root, path: relPath.default(".") }),
  z.object({ op: z.literal("fs.read"), root, path: relPath, maxBytes: z.number().int().min(1).max(512_000).default(200_000) }),
  z.object({ op: z.literal("fs.search"), root, query: z.string().min(1).max(200), path: relPath.default(".") }),
  z.object({
    op: z.literal("fs.write"),
    root,
    path: relPath,
    content: z.string().max(1_000_000),
    /** sha256 of the version Clara read. Required to replace an existing file, so unseen edits are never overwritten. */
    expectedSha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  }),
  z.object({ op: z.literal("cmd.run"), root, argv: z.array(z.string().max(1000)).min(1).max(64), cwd: relPath.default(".") }),
  /** A command line, run by the computer's shell. Only in a folder shared with --shell (ADR 0017). */
  z.object({ op: z.literal("cmd.shell"), root, command: z.string().min(1).max(4000), cwd: relPath.default(".") }),
  z.object({ op: z.literal("git.status"), root }),
  z.object({ op: z.literal("git.diff"), root, staged: z.boolean().default(false), path: relPath.optional() }),
  z.object({ op: z.literal("git.log"), root, limit: z.number().int().min(1).max(50).default(10) }),
  z.object({ op: z.literal("git.branch"), root, name: z.string().min(1).max(200) }),
  z.object({ op: z.literal("git.commit"), root, message: z.string().min(1).max(2000), files: z.array(relPath).min(1).max(200) }),
  z.object({ op: z.literal("git.push"), root }),
  // Screen control (ADR 0017). `session` ties control to the one chat the person approved it for.
  z.object({ op: z.literal("screen.apps") }),
  z.object({ op: z.literal("screen.start"), session: screenSession, goal: z.string().min(3).max(300), apps: z.array(appName).min(1).max(10), minutes: z.number().int().min(1).max(60).default(15) }),
  z.object({ op: z.literal("screen.look"), session: screenSession }),
  z.object({ op: z.literal("screen.open"), session: screenSession, app: appName }),
  z.object({ op: z.literal("screen.act"), session: screenSession, input: ScreenInput }),
  z.object({ op: z.literal("screen.stop"), session: screenSession }),
]);
export type BridgeOperation = z.infer<typeof BridgeOperation>;
export type BridgeOpName = BridgeOperation["op"];

export type ScreenOperation = Extract<BridgeOperation, { op: `screen.${string}` }>;
export type FolderOperation = Exclude<BridgeOperation, ScreenOperation>;
export const isScreenOperation = (op: BridgeOperation): op is ScreenOperation => op.op.startsWith("screen.");

export const BRIDGE_OPS = BridgeOperation.options.map((o) => o.shape.op.value) as BridgeOpName[];

export const BridgeErrorCode = z.enum([
  "not_granted",
  "outside_root",
  "protected_path",
  "not_found",
  "conflict",
  "too_large",
  "invalid",
  "failed",
  "timeout",
  /** Clara has no control session, or it ended. */
  "no_control",
  /** The person is using the computer, so Clara stepped back. */
  "person_active",
]);
export type BridgeErrorCode = z.infer<typeof BridgeErrorCode>;

export const BridgeResult = z.union([
  z.object({ ok: z.literal(true), data: z.unknown() }),
  z.object({ ok: z.literal(false), code: BridgeErrorCode, error: z.string().max(4000) }),
]);
export type BridgeResult = z.infer<typeof BridgeResult>;

/** What a device reports it has granted: folder names and what each allows. Never paths. */
export const GrantSummary = z.object({
  roots: z
    .array(
      z.object({
        name: root,
        write: z.boolean(),
        git: z.boolean(),
        gitPush: z.boolean(),
        shell: z.boolean().optional(),
        commands: z.array(z.array(z.string().max(200)).min(1).max(16)).max(100),
      }),
    )
    .max(50),
  /** Apps Clara may see and use on this computer. Missing when screen control is off. */
  screen: z.object({ apps: z.array(appName).max(100) }).optional(),
});
export type GrantSummary = z.infer<typeof GrantSummary>;
