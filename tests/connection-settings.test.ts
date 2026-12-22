import { describe, expect, it } from "vitest";
import { APPS, connectorOfApp } from "../shared/connectors/apps";
import { CONNECTOR_IDS } from "../shared/connectors/catalog";
import { DEFAULT_GITHUB_SETTINGS, getGitHubSettings, repoAllowed, requestConnector, requestedConnectors, saveGitHubSettings } from "../shared/connectors/settings";
import { decidePermission } from "../agent/lib/permissions";
import { addUser, testDb } from "./helpers/db";

describe("connection settings", () => {
  it("limits Clara to the repositories the person picked", () => {
    const settings = { ...DEFAULT_GITHUB_SETTINGS, repoScope: "selected" as const, repos: ["acme/Shop"] };
    expect(repoAllowed(settings, { owner: "Acme", repo: "shop" })).toBe(true);
    expect(repoAllowed(settings, { owner: "acme", repo: "other" })).toBe(false);
    expect(repoAllowed(DEFAULT_GITHUB_SETTINGS, { owner: "acme", repo: "other" })).toBe(true);
  });

  it("saves only real repository names, per person", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    await saveGitHubSettings(db, "u1", { repoScope: "selected", repos: ["acme/shop", "acme/shop", "not a repo"], askBeforeComment: false });
    expect(await getGitHubSettings(db, "u1")).toEqual({ repoScope: "selected", repos: ["acme/shop"], askBeforeComment: false });
    expect(await getGitHubSettings(db, "nobody")).toBeNull();
  });

  it("always asks before a push, a pull request or, by default, a comment", () => {
    for (const tool of ["repo_push", "repo_open_pr", "repo_comment"]) expect(decidePermission(tool, {})).toBe("user-approval");
  });

  it("offers access details exactly for the apps Clara can reach", () => {
    for (const app of APPS) expect(app.access !== undefined, app.id).toBe(app.id === "github" || connectorOfApp(app) !== undefined);
    for (const id of CONNECTOR_IDS) expect(APPS.some((a) => a.id === id), id).toBe(true);
  });

  it("keeps requests for new connectors", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    await requestConnector(db, "u1", "  Asana ");
    await requestConnector(db, "u1", "Asana");
    expect(await requestedConnectors(db, "u1")).toEqual(["Asana"]);
  });
});
