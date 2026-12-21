import { DefaultSandbox, defineSandbox } from "eve/sandbox";
import { applyBasePolicy } from "../../lib/sandbox-policy";

export const environment = DefaultSandbox.environment();

export default defineSandbox(async () => {
  const sandbox = await environment.open();
  await applyBasePolicy(sandbox);
  return sandbox;
});
