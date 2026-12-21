import { boolean, customType, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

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

export const schema = { user, session, account, verification, providerKey, userSettings, chat, artifact, artifactContent, project, memoryItem };
