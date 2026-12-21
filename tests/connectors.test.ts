import { describe, expect, it } from "vitest";
import {
  CONNECTORS,
  connectorOfTool,
  connectorSetup,
  connectorToolTier,
  googleScopesFor,
  scopesCover,
} from "../shared/connectors/catalog";

describe("connector catalog", () => {
  it("chooses Vercel Connect, Google or nothing per deployment", () => {
    expect(connectorSetup(CONNECTORS.notion, {})).toMatchObject({ mode: "unavailable" });
    expect(connectorSetup(CONNECTORS.notion, { CLARA_CONNECT_NOTION: " conn_1 " })).toEqual({ mode: "vercel-connect", connectorUid: "conn_1" });
    expect(connectorSetup(CONNECTORS.gmail, {})).toMatchObject({ mode: "unavailable" });
    expect(connectorSetup(CONNECTORS.gmail, { GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "s" })).toEqual({ mode: "google" });
    expect(connectorSetup(CONNECTORS.gmail, { GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "s", CLARA_CONNECT_GMAIL: "g" })).toMatchObject({
      mode: "vercel-connect",
    });
  });

  it("asks Google only for the scopes of the chosen services", () => {
    const scopes = googleScopesFor(["gmail"]);
    expect(scopes).toContain("https://www.googleapis.com/auth/gmail.compose");
    expect(scopes.some((s) => s.includes("drive"))).toBe(false);
    expect(scopes.slice(0, 3)).toEqual(["openid", "email", "profile"]);
    expect(scopesCover(scopes, CONNECTORS.gmail)).toBe(true);
    expect(scopesCover(scopes, CONNECTORS.drive)).toBe(false);
    expect(scopesCover(scopes, CONNECTORS.notion)).toBe(false);
  });

  it("classifies connection tools by what they do", () => {
    expect(connectorToolTier("gmail__search_threads")).toBe("read");
    expect(connectorToolTier("drive__getFile")).toBe("read");
    expect(connectorToolTier("calendar__list_events")).toBe("read");
    expect(connectorToolTier("gmail__create_draft")).toBe("draft");
    expect(connectorToolTier("gmail__send_message")).toBe("external");
    expect(connectorToolTier("gmail__send_draft")).toBe("external");
    expect(connectorToolTier("calendar__create_event")).toBe("external");
    expect(connectorToolTier("slack__post_message")).toBe("external");
    expect(connectorToolTier("notion__update_page")).toBe("external");
    expect(connectorToolTier("drive__get_and_share")).toBe("external");
    expect(connectorToolTier("notion__frobnicate")).toBe("external");
    expect(connectorToolTier("")).toBe("external");
  });

  it("recognises Clara's connection tools only", () => {
    expect(connectorOfTool("gmail__search")).toBe("gmail");
    expect(connectorOfTool("eve__search")).toBeUndefined();
    expect(connectorOfTool("bash")).toBeUndefined();
  });
});
