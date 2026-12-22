import type { ClaraAuth } from "../auth";
import type { Db } from "../db/client";
import { githubConnection } from "../github-auth";
import { type App, APPS, connectorOfApp } from "./apps";
import { type ConnectorSetup, CONNECTORS, connectorSetup, type SetupEnv } from "./catalog";
import { googleAccessToken, googleLink } from "./google";
import { getGitHubSettings } from "./settings";

/** Where one app stands for one person. */
export interface AppStatus {
  id: string;
  /** Null when it isn't connected. Vercel Connect apps stay null: eve asks for a sign-in when Clara first uses them. */
  state: "connected" | "reconnect" | null;
  mode: ConnectorSetup["mode"] | "github" | "none";
  /** One line for a connected app: what Clara may do, or what went wrong. */
  note: string;
}

const NOTES: Record<string, { connected: string; expired: string }> = {
  gmail: { connected: "Read and draft. Sending always asks you.", expired: "Sign-in expired. Reconnect to keep reading mail." },
  calendar: { connected: "Events and free time. Changes always ask you.", expired: "Sign-in expired. Reconnect to keep scheduling." },
  drive: { connected: "Find and read files. Changes always ask you.", expired: "Sign-in expired. Reconnect to keep reading files." },
  sheets: { connected: "Read spreadsheets. Changes always ask you.", expired: "Sign-in expired. Reconnect to keep reading spreadsheets." },
  docs: { connected: "Read documents. Changes always ask you.", expired: "Sign-in expired. Reconnect to keep reading documents." },
  slides: { connected: "Read decks. Changes always ask you.", expired: "Sign-in expired. Reconnect to keep reading decks." },
};

export function repoSummary(settings: { repoScope: "all" | "selected"; repos: readonly string[] } | null): string {
  if (!settings || settings.repoScope === "all") return "all repositories";
  return `${settings.repos.length} ${settings.repos.length === 1 ? "repository" : "repositories"}`;
}

const setupOf = (app: App, env: SetupEnv): AppStatus["mode"] => {
  if (app.id === "github") return env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET ? "github" : "unavailable";
  const id = connectorOfApp(app);
  return id ? connectorSetup(CONNECTORS[id], env).mode : "none";
};

/** Every app's standing. A Google grant is checked by asking for a token, so an expired one shows. */
export async function appStatuses(auth: ClaraAuth, db: Db, userId: string, env: SetupEnv): Promise<AppStatus[]> {
  const [google, github, settings] = await Promise.all([googleLink(db, userId), githubConnection(db, userId), getGitHubSettings(db, userId)]);
  const googleWorks = google.linked ? await googleAccessToken(auth, db, userId).then((t) => t !== null, () => false) : false;
  return APPS.map((app) => {
    const mode = setupOf(app, env);
    const connector = connectorOfApp(app);
    if (app.id === "github" && github.connected) {
      return github.canWrite
        ? { id: app.id, mode, state: "connected" as const, note: `Developer hat · ${repoSummary(settings)}. Pushes and pull requests ask you.` }
        : { id: app.id, mode, state: "reconnect" as const, note: "Used to sign in only. Reconnect to give Clara your repositories." };
    }
    if (mode === "google" && connector && google.connectors.includes(connector)) {
      const notes = NOTES[app.id];
      return googleWorks
        ? { id: app.id, mode, state: "connected" as const, note: notes?.connected ?? app.blurb }
        : { id: app.id, mode, state: "reconnect" as const, note: notes?.expired ?? "Sign-in expired. Reconnect to keep using it." };
    }
    return { id: app.id, mode, state: null, note: app.blurb };
  });
}
