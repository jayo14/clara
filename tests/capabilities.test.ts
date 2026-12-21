import { describe, expect, it } from "vitest";
import { describeCapabilities } from "../agent/lib/capabilities";

const google = { GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "s" };

describe("describeCapabilities", () => {
  it("tells Clara exactly what is ready and what to ask for", () => {
    const r = describeCapabilities({ env: { ...google, CLARA_CONNECT_SLACK: "c" }, signedIn: true, googleCovered: ["gmail"], githubConnected: false });
    const status = Object.fromEntries(r.connectors.map((c) => [c.id, c.status]));
    expect(status).toEqual({
      github: "needs-connecting",
      gmail: "ready",
      drive: "needs-connecting",
      calendar: "needs-connecting",
      notion: "not-available",
      slack: "sign-in-on-first-use",
    });
    expect(r.connectors.find((c) => c.id === "drive")?.next).toContain("Settings → Connections");
    expect(r.specialists.map((s) => s.name)).toContain("document-analyst");
    expect(r.deliverables.join(" ")).toContain(".pptx");
  });

  it("never claims Google is ready for someone who isn't signed in", () => {
    const r = describeCapabilities({ env: google, signedIn: false, googleCovered: ["gmail"], githubConnected: false });
    expect(r.connectors.find((c) => c.id === "gmail")?.status).toBe("needs-connecting");
  });
});
