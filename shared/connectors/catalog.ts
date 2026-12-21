/*
 * The connectors Clara knows (PRODUCT_SPEC §9: GitHub first, then Gmail, Drive, Calendar, Notion,
 * Slack). Pure data: the agent builds eve connections from it, the web app builds Settings →
 * Connections from it, and the capabilities tool reports it. GitHub has its own tools (ADR 0007).
 */

export type ConnectorId = "gmail" | "drive" | "calendar" | "notion" | "slack";

export type ConnectorAuth =
  /** The user's Google account, linked in Settings with these scopes (Better Auth). */
  | { kind: "google"; scopes: readonly string[] }
  /** A Vercel Connect connector: eve asks the user to sign in the first time it's used. */
  | { kind: "vercel-connect" };

export interface Connector {
  id: ConnectorId;
  title: string;
  /** What the model reads to pick a connection. */
  description: string;
  /** What the person reads in Settings. */
  summary: string;
  mcpUrl: string;
  auth: ConnectorAuth;
  /** Environment variable holding a Vercel Connect connector UID. Set, it replaces `auth`. */
  connectEnv: string;
}

export const GOOGLE_BASE_SCOPES = ["openid", "email", "profile"] as const;

export const CONNECTORS: Record<ConnectorId, Connector> = {
  gmail: {
    id: "gmail",
    title: "Gmail",
    description: "The user's Gmail: search and read threads, write drafts and, with the user's approval, send.",
    summary: "Search and read mail, draft replies. Sending always asks you first.",
    mcpUrl: "https://gmailmcp.googleapis.com/mcp/v1",
    auth: {
      kind: "google",
      scopes: ["https://www.googleapis.com/auth/gmail.readonly", "https://www.googleapis.com/auth/gmail.compose"],
    },
    connectEnv: "CLARA_CONNECT_GMAIL",
  },
  drive: {
    id: "drive",
    title: "Google Drive",
    description: "The user's Google Drive: search, list and read files, Docs, Sheets and Slides.",
    summary: "Find and read your files. Clara only changes files she created.",
    mcpUrl: "https://drivemcp.googleapis.com/mcp/v1",
    auth: {
      kind: "google",
      scopes: ["https://www.googleapis.com/auth/drive.readonly", "https://www.googleapis.com/auth/drive.file"],
    },
    connectEnv: "CLARA_CONNECT_DRIVE",
  },
  calendar: {
    id: "calendar",
    title: "Google Calendar",
    description: "The user's Google Calendar: calendars, events and free/busy; creating or changing events needs approval.",
    summary: "Read your calendars and availability. New or changed events ask you first.",
    mcpUrl: "https://calendarmcp.googleapis.com/mcp/v1",
    auth: {
      kind: "google",
      scopes: [
        "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
        "https://www.googleapis.com/auth/calendar.events.freebusy",
        "https://www.googleapis.com/auth/calendar.events",
      ],
    },
    connectEnv: "CLARA_CONNECT_CALENDAR",
  },
  notion: {
    id: "notion",
    title: "Notion",
    description: "The user's Notion workspace: search and read pages and databases; edits need approval.",
    summary: "Search and read pages and databases. Edits ask you first.",
    mcpUrl: "https://mcp.notion.com/mcp",
    auth: { kind: "vercel-connect" },
    connectEnv: "CLARA_CONNECT_NOTION",
  },
  slack: {
    id: "slack",
    title: "Slack",
    description: "The user's Slack: search messages and channels, read threads; posting needs approval.",
    summary: "Search and read messages. Posting asks you first.",
    mcpUrl: "https://mcp.slack.com/mcp",
    auth: { kind: "vercel-connect" },
    connectEnv: "CLARA_CONNECT_SLACK",
  },
};

export const CONNECTOR_IDS = Object.keys(CONNECTORS) as ConnectorId[];

export function isConnectorId(value: string): value is ConnectorId {
  return value in CONNECTORS;
}

/** How a connector reaches its credentials on this deployment, or why it can't. */
export type ConnectorSetup =
  | { mode: "vercel-connect"; connectorUid: string }
  | { mode: "google" }
  | { mode: "unavailable"; reason: string };

export interface SetupEnv {
  [key: string]: string | undefined;
}

export function connectorSetup(c: Connector, env: SetupEnv): ConnectorSetup {
  const uid = env[c.connectEnv]?.trim();
  if (uid) return { mode: "vercel-connect", connectorUid: uid };
  if (c.auth.kind === "google") {
    return env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? { mode: "google" }
      : { mode: "unavailable", reason: "Google sign-in isn't configured on this deployment (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET)." };
  }
  return { mode: "unavailable", reason: `No Vercel Connect connector is set for ${c.title} (${c.connectEnv}).` };
}

/** Every Google scope a set of connectors needs, base scopes first. */
export function googleScopesFor(ids: readonly ConnectorId[]): string[] {
  const out = new Set<string>(GOOGLE_BASE_SCOPES);
  for (const id of ids) {
    const a = CONNECTORS[id].auth;
    if (a.kind === "google") for (const s of a.scopes) out.add(s);
  }
  return [...out];
}

/** Whether a granted scope list covers a connector. */
export function scopesCover(granted: readonly string[], c: Connector): boolean {
  if (c.auth.kind !== "google") return false;
  const have = new Set(granted);
  return c.auth.scopes.every((s) => have.has(s));
}

// ── Tool risk ──────────────────────────────────────────────────────────────

export type ConnectorToolTier = "read" | "draft" | "external";

const READ_VERBS = new Set([
  "search", "list", "get", "read", "fetch", "query", "find", "lookup", "describe", "retrieve", "view", "show",
  "count", "check", "download", "export", "summarize", "whoami", "me",
]);

/**
 * How risky a connection tool is, from its name (`gmail__search_threads`, `slack__post_message`).
 * Reads run; drafts run (nothing leaves the account); everything else, including names Clara
 * doesn't recognise, waits for the user.
 */
export function connectorToolTier(toolName: string): ConnectorToolTier {
  const bare = toolName.includes("__") ? toolName.slice(toolName.lastIndexOf("__") + 2) : toolName;
  const words = bare
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (words.length === 0) return "external";
  if (words.some((w) => w === "send" || w === "delete" || w === "share" || w === "post" || w === "trash")) return "external";
  if (words.includes("draft") || words.includes("drafts")) return "draft";
  return READ_VERBS.has(words[0] as string) ? "read" : "external";
}

/** The connector a tool belongs to, if it's one of Clara's connection tools. */
export function connectorOfTool(toolName: string): ConnectorId | undefined {
  const i = toolName.indexOf("__");
  if (i <= 0) return undefined;
  const prefix = toolName.slice(0, i);
  return isConnectorId(prefix) ? prefix : undefined;
}
