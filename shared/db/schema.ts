import { boolean, customType, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import type { Repeat } from "../repeat";
import type { RoutineId } from "../routines";

/*
 * Clara's application database. eve owns sessions, messages and execution state;
 * this schema only holds product data (users, auth, keys, chat index).
 */

// ── Better Auth core tables ────────────────────────────────────────────────

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

// ── Clara tables ───────────────────────────────────────────────────────────

/** One encrypted key per user and provider (BYOK). The plaintext never touches this table. */
export const providerKey = pgTable(
  "provider_key",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    ciphertext: text("ciphertext").notNull(),
    iv: text("iv").notNull(),
    authTag: text("auth_tag").notNull(),
    keyVersion: integer("key_version").notNull(),
    last4: text("last4").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.provider] })],
);

export const userSettings = pgTable("user_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  preferredProvider: text("preferred_provider"),
  /** autonomous | cautious | supervised (shared/autonomy.ts). Null means the default. */
  autonomy: text("autonomy"),
  /** ntfy topic for notifications on the person's phone. Null means none. */
  pushTopic: text("push_topic"),
  /** IANA name, kept by the web client from the browser. Null means unknown; read as UTC. */
  timezone: text("timezone"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A person's project: related chats that share instructions and project memory. */
export const project = pgTable(
  "project",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Standing instructions for every chat in the project, written by the user. */
    instructions: text("instructions").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("project_owner_idx").on(t.ownerId, t.updatedAt)],
);

export type TaskStatus = "planning" | "executing" | "waiting" | "completed" | "failed" | "stopped";
export interface TaskPlan {
  steps: { id: string; title: string; status: "pending" | "in_progress" | "done" | "failed" | "skipped" }[];
}

/** The chat list. Messages stay in eve; this row only says who owns which session. */
export const chat = pgTable(
  "chat",
  {
    sessionId: text("session_id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("New conversation"),
    /** The project this chat belongs to, if any. Its instructions and memory apply to the chat. */
    projectId: text("project_id").references(() => project.id, { onDelete: "set null" }),
    /** Where the task stands, kept by agent/hooks/task-record.ts. Null for chats from before it existed. */
    status: text("status").$type<TaskStatus>(),
    /** What the task is waiting for the person to do, while it waits. */
    waitingFor: text("waiting_for"),
    /** Why the last turn failed, in words for the person. */
    failure: text("failure"),
    plan: jsonb("plan").$type<TaskPlan>(),
    /** A routine that has nothing to say yet. Kept out of every list until it does. */
    quiet: boolean("quiet").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("chat_owner_idx").on(t.ownerId, t.updatedAt)],
);

/**
 * A delivered file. Each (session, name) pair has numbered versions; the bytes live in Vercel Blob
 * (private) or, in local development, in `artifact_content`. `inspection` is what trusted code
 * found when it opened the file, never what the agent claimed.
 */
export const artifact = pgTable(
  "artifact",
  {
    id: text("id").primaryKey(),
    /** The signed-in web user the run belongs to. Null for local runs with no user; never served. */
    ownerId: text("owner_id").references(() => user.id, { onDelete: "cascade" }),
    sessionId: text("session_id").notNull(),
    name: text("name").notNull(),
    format: text("format").notNull(),
    mediaType: text("media_type").notNull(),
    size: integer("size").notNull(),
    sha256: text("sha256").notNull(),
    version: integer("version").notNull(),
    storage: text("storage").notNull(),
    storageKey: text("storage_key").notNull(),
    inspection: jsonb("inspection").notNull(),
    warnings: jsonb("warnings").$type<string[]>().notNull().default([]),
    sourcePath: text("source_path"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("artifact_session_name_version_idx").on(t.sessionId, t.name, t.version),
    index("artifact_owner_idx").on(t.ownerId, t.createdAt),
  ],
);

const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
  dataType: () => "bytea",
  fromDriver: (v) => new Uint8Array(v),
});

/** Local-development storage for artifact bytes when Vercel Blob isn't configured. */
export const artifactContent = pgTable("artifact_content", {
  storageKey: text("storage_key").primaryKey(),
  data: bytea("data").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Long-term memory (PRODUCT_SPEC §10). One short statement per row, always owned by one user.
 * Provenance says where it came from; project rows apply only to that project's chats.
 */
export const memoryItem = pgTable(
  "memory_item",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    scope: text("scope").$type<"personal" | "project">().notNull(),
    projectId: text("project_id").references(() => project.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"preference" | "fact" | "assumption">().notNull(),
    content: text("content").notNull(),
    source: text("source").$type<"user-stated" | "inferred" | "settings">().notNull(),
    /** The chat the memory was saved in, if any. */
    sourceSessionId: text("source_session_id"),
    /** eve's operation or tool-call id, so a retried save doesn't create a duplicate. */
    idempotencyKey: text("idempotency_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("memory_owner_idx").on(t.ownerId, t.updatedAt),
    uniqueIndex("memory_owner_idempotency_idx").on(t.ownerId, t.idempotencyKey),
  ],
);

/** One-time codes a signed-in person creates to pair a local bridge (ADR 0011). Stored hashed. */
export const bridgePairing = pgTable("bridge_pairing", {
  codeHash: text("code_hash").primaryKey(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A paired computer. It proves itself by signing each request with its own Ed25519 key. */
export const bridgeDevice = pgTable(
  "bridge_device",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    platform: text("platform").notNull().default("unknown"),
    publicKey: text("public_key").notNull(),
    /** What the device last reported it grants (folder names, never paths). The device stays the authority. */
    grants: jsonb("grants").$type<{ roots: { name: string; write: boolean; git: boolean; gitPush: boolean; commands: string[][] }[] }>().notNull().default({ roots: [] }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [index("bridge_device_owner_idx").on(t.ownerId)],
);

/** Nonces of signed bridge requests, kept until their signature would expire anyway. */
export const bridgeNonce = pgTable(
  "bridge_nonce",
  {
    deviceId: text("device_id")
      .notNull()
      .references(() => bridgeDevice.id, { onDelete: "cascade" }),
    nonce: text("nonce").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.deviceId, t.nonce] })],
);

/** One operation Clara asked a device to run, and its result. One row per tool call. */
export const bridgeOperation = pgTable(
  "bridge_operation",
  {
    id: text("id").primaryKey(),
    deviceId: text("device_id")
      .notNull()
      .references(() => bridgeDevice.id, { onDelete: "cascade" }),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    sessionId: text("session_id").notNull(),
    callId: text("call_id").notNull(),
    op: text("op").notNull(),
    input: jsonb("input").notNull(),
    status: text("status").$type<"pending" | "claimed" | "done" | "expired">().notNull().default("pending"),
    result: jsonb("result"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex("bridge_operation_call_idx").on(t.sessionId, t.callId),
    index("bridge_operation_device_idx").on(t.deviceId, t.status, t.createdAt),
  ],
);

export type AgentRunStatus = "waiting" | "running" | "completed" | "failed" | "blocked" | "stopped";

/**
 * One specialist assignment made by `delegate`. Written by the tool itself, so the Tasks, Agents and
 * run screens show what actually ran rather than what an agent says about itself.
 */
export const agentRun = pgTable(
  "agent_run",
  {
    /** `<delegate call id>:<assignment id>`, stable across workflow replays. */
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    sessionId: text("session_id").notNull(),
    callId: text("call_id").notNull(),
    assignmentId: text("assignment_id").notNull(),
    target: text("target").notNull(),
    role: text("role"),
    title: text("title").notNull(),
    objective: text("objective").notNull(),
    dependsOn: jsonb("depends_on").$type<string[]>().notNull().default([]),
    wave: integer("wave").notNull(),
    position: integer("position").notNull(),
    maxToolCalls: integer("max_tool_calls").notNull(),
    maxDurationMs: integer("max_duration_ms").notNull(),
    status: text("status").$type<AgentRunStatus>().notNull().default("waiting"),
    attempt: integer("attempt").notNull().default(1),
    /** Completed on the first try, with every file it claimed actually delivered. */
    verified: boolean("verified"),
    summary: text("summary"),
    result: jsonb("result").$type<{ findings: string[]; evidence: string[]; artifacts: string[]; errors: string[] }>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("agent_run_session_idx").on(t.sessionId, t.createdAt), index("agent_run_owner_idx").on(t.ownerId, t.target, t.createdAt)],
);

/** What a person changed about one of Clara's hats. The ceilings can only be lowered (agent/lib/hats.ts). */
export const hatSetting = pgTable(
  "hat_setting",
  {
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    target: text("target").notNull(),
    instructions: text("instructions").notNull().default(""),
    maxToolCalls: integer("max_tool_calls"),
    maxDurationMs: integer("max_duration_ms"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.ownerId, t.target] })],
);

/** Everything on the Schedules page: events, to dos, and work Clara does at a set time. */
export const scheduleItem = pgTable(
  "schedule_item",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"event" | "todo" | "clara">().notNull(),
    title: text("title").notNull(),
    /** Place or short note, shown under the title. */
    note: text("note").notNull().default(""),
    /** Null for a to do that isn't on the calendar yet. */
    startsAt: timestamp("starts_at", { withTimezone: true }),
    durationMinutes: integer("duration_minutes").notNull().default(60),
    allDay: boolean("all_day").notNull().default(false),
    dueAt: timestamp("due_at", { withTimezone: true }),
    doneAt: timestamp("done_at", { withTimezone: true }),
    /** For Clara's work: what she is asked to do when the time comes. */
    prompt: text("prompt"),
    runState: text("run_state").$type<"scheduled" | "starting" | "started" | "failed">(),
    runError: text("run_error"),
    sessionId: text("session_id"),
    /** How it repeats (shared/repeat.ts). Only the next occurrence exists; starting it adds the one after. */
    repeat: jsonb("repeat").$type<Repeat>(),
    /** The first occurrence's id, shared by all of them. */
    seriesId: text("series_id"),
    /** One of Clara's own routines (shared/routines.ts), whose request is written when it runs. */
    routine: text("routine").$type<RoutineId>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("schedule_session_idx").on(t.sessionId), index("schedule_owner_idx").on(t.ownerId, t.startsAt), index("schedule_due_idx").on(t.kind, t.runState, t.startsAt)],
);

/** What Clara wants the person to know when they aren't looking at the chat. */
export const notification = pgTable(
  "notification",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The chat it came from. */
    sessionId: text("session_id"),
    kind: text("kind").$type<"update" | "needs_you" | "problem">().notNull(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (t) => [index("notification_owner_idx").on(t.ownerId, t.createdAt)],
);

/** How far one connected app may go. `askBefore` only ever adds approvals. */
export const connectionSetting = pgTable(
  "connection_setting",
  {
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    connector: text("connector").notNull(),
    /** GitHub: every repository the account reaches, or only the ones in `repos`. */
    repoScope: text("repo_scope").$type<"all" | "selected">().notNull().default("all"),
    repos: jsonb("repos").$type<string[]>().notNull().default([]),
    askBefore: jsonb("ask_before").$type<string[]>().notNull().default([]),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.ownerId, t.connector] })],
);

/** Apps people asked Clara to support. */
export const connectorRequest = pgTable(
  "connector_request",
  {
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.ownerId, t.name] })],
);

export type ComputerDriver = "clara" | "paused" | "user";
export type ComputerStep = { label: string; state: "done" | "active" | "failed" | "pending" };

/** A browser Clara is using for a task: who is driving it, and the last thing on its screen. */
export const computerSession = pgTable(
  "computer_session",
  {
    /** The root session it belongs to: a task has one computer. */
    sessionId: text("session_id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    driver: text("driver").$type<ComputerDriver>().notNull().default("clara"),
    status: text("status").$type<"active" | "closed">().notNull().default("active"),
    url: text("url").notNull().default(""),
    title: text("title").notNull().default(""),
    /** Why Clara needs the person, while she waits for them. */
    waitingFor: text("waiting_for"),
    steps: jsonb("steps").$type<ComputerStep[]>().notNull().default([]),
    /** Where Clara last pointed, as fractions of the frame. */
    pointer: jsonb("pointer").$type<{ x: number; y: number }>(),
    /** Latest screenshot, JPEG as base64. Overwritten on every action. */
    frame: text("frame"),
    frameAt: timestamp("frame_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("computer_owner_idx").on(t.ownerId)],
);

/** The branch a task is working on, as it stood after the last commit. One row per repository. */
export const repoChange = pgTable(
  "repo_change",
  {
    sessionId: text("session_id").notNull(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** owner/name */
    repo: text("repo").notNull(),
    branch: text("branch").notNull(),
    base: text("base").notNull(),
    head: text("head").notNull(),
    pushedHead: text("pushed_head"),
    pullUrl: text("pull_url"),
    files: jsonb("files").$type<ChangedFile[]>().notNull().default([]),
    commits: jsonb("commits").$type<{ sha: string; message: string }[]>().notNull().default([]),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.repo] })],
);

export type ChangedFile = { path: string; additions: number; deletions: number; /** Unified diff hunks, or null when binary or too large. */ patch: string | null };

export type DesignItemData =
  | { kind: "frame"; name: string; x: number; y: number; width: number; height: number; html: string }
  | { kind: "note"; x: number; y: number; text: string }
  | { kind: "comment"; frameId: string | null; x: number; y: number; text: string; author: "user" | "clara"; replyTo: string | null };

/** What is on a task's design canvas: frames Clara draws, notes and comments. */
export const designItem = pgTable(
  "design_item",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id").notNull(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    data: jsonb("data").$type<DesignItemData>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("design_item_session_idx").on(t.ownerId, t.sessionId, t.createdAt)],
);

/** A link the person made so others can view one file or canvas. The link's token is never stored. */
export const shareLink = pgTable(
  "share_link",
  {
    tokenHash: text("token_hash").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"artifact" | "design">().notNull(),
    /** An artifact id, or the session whose canvas is shared. */
    targetId: text("target_id").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("share_link_owner_idx").on(t.ownerId, t.targetId)],
);

export const schema = { user, session, account, verification, providerKey, userSettings, chat, artifact, artifactContent, project, memoryItem, bridgePairing, bridgeDevice, bridgeNonce, bridgeOperation, agentRun, hatSetting, scheduleItem, connectionSetting, connectorRequest, computerSession, repoChange, designItem, shareLink };
