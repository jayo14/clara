import { DefaultSandbox, defineSandbox } from "eve/sandbox";

/**
 * The browser's own sandbox. It reaches the open web, so it is kept apart from the sandboxes that hold
 * repositories and files, and nothing from them is ever copied here (ADR 0013).
 */
export const environment = DefaultSandbox.environment({
  prepare: async (sandbox) => {
    try {
      const { installAgentBrowser } = await import("@eve/agent-browser/sandbox");
      await installAgentBrowser(sandbox);
    } catch (error) {
      // just-bash can't run a browser. The tool says so when it's used; the build goes on.
      console.warn("clara: no browser in this sandbox", error instanceof Error ? error.message : error);
    }
  },
});

export default defineSandbox(() => environment.open());
