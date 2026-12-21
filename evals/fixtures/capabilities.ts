import type { ToolStubOutcome } from "eve/evals";

type Status = "ready" | "sign-in-on-first-use" | "needs-connecting" | "not-available";

/** A `capabilities` output shaped like agent/lib/capabilities.ts returns it. */
export function capabilitiesOutcome(status: Partial<Record<"github" | "gmail" | "drive" | "calendar" | "notion" | "slack", Status>>): ToolStubOutcome {
  const titles = { github: "GitHub", gmail: "Gmail", drive: "Google Drive", calendar: "Google Calendar", notion: "Notion", slack: "Slack" };
  return {
    response: {
      connectors: Object.entries(titles).map(([id, title]) => {
        const s = status[id as keyof typeof titles] ?? "not-available";
        const where = id === "github" ? "Settings → GitHub" : "Settings → Connections";
        return {
          id,
          title,
          status: s,
          summary: `${title} access.`,
          ...(s === "needs-connecting" ? { next: `Ask the person to connect ${title} in ${where}, then send another message.` } : {}),
          ...(s === "not-available" ? { next: "Not set up on this deployment; an administrator has to configure it." } : {}),
        };
      }),
      specialists: [],
      deliverables: ["Word document (.docx)", "PDF (.pdf)"],
      howToFindTools: "Use eve__search.",
    },
  };
}
