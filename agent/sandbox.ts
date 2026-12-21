import { DefaultSandbox, defineSandbox } from "eve/sandbox";
import { applyBasePolicy } from "./lib/sandbox-policy";

// Vercel Sandbox when deployed, Docker when running locally, just-bash in `eve dev` otherwise.
export const environment = DefaultSandbox.environment();

export default defineSandbox(async () => {
  const sandbox = await environment.open();
  // Egress limited to GitHub and package registries where the provider enforces policy.
  await applyBasePolicy(sandbox);
  return sandbox;
});
