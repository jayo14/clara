import { describe, expect, it } from "vitest";
import { connectorApproval, connectorUserId, planConnections } from "../agent/lib/connections";

const google = { GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "s" };

describe("planConnections", () => {
  it("offers nothing on a deployment with no connectors set up", () => {
    expect(planConnections({}, ["gmail"])).toEqual([]);
  });

  it("offers Google services only when the user's grant covers them", () => {
    expect(planConnections(google, [])).toEqual([]);
    expect(planConnections(google, ["gmail", "calendar"])).toEqual([
      { id: "gmail", mode: "google" },
      { id: "calendar", mode: "google" },
    ]);
  });

  it("always offers Vercel Connect connectors, which sign in on first use", () => {
    expect(planConnections({ CLARA_CONNECT_NOTION: "c1", CLARA_CONNECT_GMAIL: "g1" }, [])).toEqual([
      { id: "gmail", mode: "vercel-connect", connectorUid: "g1" },
      { id: "notion", mode: "vercel-connect", connectorUid: "c1" },
    ]);
  });
});

describe("connection guards", () => {
  it("approves reads and holds writes", () => {
    expect(connectorApproval({ toolName: "slack__search_messages" })).toBe("not-applicable");
    expect(connectorApproval({ toolName: "slack__post_message" })).toBe("user-approval");
  });

  it("only gives connectors to signed-in web users", () => {
    expect(connectorUserId({ principalType: "user", authenticator: "clara-web", principalId: "u1" }, "clara-web")).toBe("u1");
    expect(connectorUserId({ principalType: "user", authenticator: "local-dev", principalId: "dev" }, "clara-web")).toBeUndefined();
    expect(connectorUserId(null, "clara-web")).toBeUndefined();
  });
});
