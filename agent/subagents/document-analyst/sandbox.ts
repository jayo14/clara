import { DefaultSandbox, defineSandbox } from "eve/sandbox";
import { prepareOfficeToolkit } from "../../lib/office-toolkit";
import { applyBasePolicy } from "../../lib/sandbox-policy";

// The template ships with the office generators (see lib/office-toolkit.ts).
export const environment = DefaultSandbox.environment({ prepare: prepareOfficeToolkit });

export default defineSandbox(async () => {
  const sandbox = await environment.open();
  await applyBasePolicy(sandbox);
  return sandbox;
});
