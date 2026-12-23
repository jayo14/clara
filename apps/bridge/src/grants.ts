import { z } from "zod";
import { appName, type GrantSummary } from "../../../shared/bridge/protocol";

/**
 * What the person has granted on this computer. Only the bridge's own CLI writes this file; the
 * server and the model can't change it. Every operation is checked against it here, on the device.
 */

export const GrantedRoot = z.object({
  /** The label Clara uses for this folder. */
  name: z.string().regex(/^[A-Za-z0-9._-]{1,64}$/),
  /** Absolute, resolved path on this computer. Never sent to the server. */
  path: z.string().min(1),
  write: z.boolean().default(false),
  git: z.boolean().default(false),
  gitPush: z.boolean().default(false),
  /** Lets Clara run any command line here. A shell isn't confined to the folder. */
  shell: z.boolean().optional(),
  /** Commands Clara may run here, as exact argv. A last element of "..." allows extra arguments. */
  commands: z.array(z.array(z.string().min(1)).min(1)).default([]),
});
export type GrantedRoot = z.infer<typeof GrantedRoot>;

export const Grants = z.object({
  roots: z.array(GrantedRoot).default([]),
  /** Apps Clara may see and use while the person has given her control. Missing means off. */
  screen: z.object({ apps: z.array(appName).default([]) }).optional(),
});
export type Grants = z.infer<typeof Grants>;

export const EMPTY_GRANTS: Grants = { roots: [] };

/** What the server may know: names and permissions, never local paths. */
export function summarise(grants: Grants): GrantSummary {
  return {
    roots: grants.roots.map((r) => ({ name: r.name, write: r.write, git: r.git, gitPush: r.gitPush, ...(r.shell ? { shell: true } : {}), commands: r.commands })),
    ...(grants.screen ? { screen: { apps: grants.screen.apps } } : {}),
  };
}
