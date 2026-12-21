import { FORMATS } from "../../shared/artifacts/formats";
import { CONNECTOR_IDS, CONNECTORS, type ConnectorId, connectorSetup, type SetupEnv } from "../../shared/connectors/catalog";
import { SPECIALISTS } from "./contracts";

/*
 * What Clara can do for this person right now, and what they'd need to connect for more. The
 * model reads this instead of guessing, so it can say "connect Gmail in Settings → Connections"
 * rather than pretending to have inbox access.
 */

export type ConnectorStatus = "ready" | "sign-in-on-first-use" | "needs-connecting" | "not-available";

export interface CapabilityReport {
  connectors: { id: ConnectorId | "github"; title: string; status: ConnectorStatus; summary: string; next?: string }[];
  specialists: { name: string; description: string }[];
  deliverables: string[];
  howToFindTools: string;
}

export interface CapabilityInput {
  env: SetupEnv;
  signedIn: boolean;
  googleCovered: readonly ConnectorId[];
  githubConnected: boolean;
}

export function describeCapabilities(input: CapabilityInput): CapabilityReport {
  const settings = "Settings → Connections";
  const connectors: CapabilityReport["connectors"] = CONNECTOR_IDS.map((id) => {
    const c = CONNECTORS[id];
    const setup = connectorSetup(c, input.env);
    const base = { id, title: c.title, summary: c.summary };
    if (setup.mode === "unavailable") {
      return { ...base, status: "not-available" as const, next: "Not set up on this deployment; an administrator has to configure it." };
    }
    if (setup.mode === "vercel-connect") {
      return { ...base, status: "sign-in-on-first-use" as const, next: "Use it: the person is asked to sign in the first time." };
    }
    if (!input.signedIn) {
      return { ...base, status: "needs-connecting" as const, next: "The person has to sign in to the Clara web app first." };
    }
    return input.googleCovered.includes(id)
      ? { ...base, status: "ready" as const }
      : { ...base, status: "needs-connecting" as const, next: `Ask the person to connect ${c.title} in ${settings}, then send another message.` };
  });
  connectors.unshift({
    id: "github",
    title: "GitHub",
    summary: "Clone repositories, push branches and open pull requests (push and PRs ask first).",
    ...(input.githubConnected
      ? { status: "ready" as const }
      : { status: "needs-connecting" as const, next: "Ask the person to connect GitHub in Settings → GitHub." }),
  });
  return {
    connectors,
    specialists: Object.entries(SPECIALISTS).map(([name, s]) => ({ name, description: s.description })),
    deliverables: Object.values(FORMATS).map((f) => `${f.label} (.${f.format})`),
    howToFindTools:
      'Ready connectors\' tools are found with eve__search (for example "gmail__" lists Gmail\'s tools) and called with eve__tool. Load a skill with eve__skill when a task matches it.',
  };
}
