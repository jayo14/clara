import { realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { pair, serve } from "./client";
import { bridgeHome, loadGrants, loadIdentity, saveGrants } from "./config";
import type { GrantedRoot } from "./grants";
import { tooBroad } from "./policy";
import { isSensitiveApp, sameApp } from "./screen/control";
import { screenDriver } from "./screen/drivers";

/**
 * clara-bridge: lets Clara work in folders you choose on this computer. You decide every grant
 * here, on the computer; nothing Clara or the server sends can add one.
 */

const USAGE = `clara-bridge <command>

  pair <server-url> <code> [--name <name>]   Pair this computer (code from Clara → Settings → Devices)
  grant <name> <folder> [--write] [--git] [--push] [--shell]
                                             Share a folder with Clara under <name>. --shell lets
                                             her run any command there, asking you each time
  allow <name> -- <command...>               Let Clara run one command in a shared folder
                                             (end with ... to allow extra arguments)
  disallow <name> -- <command...>            Remove an allowed command
  screen allow <app> [--anyway]              Let Clara see and use one app, once you give her control
  screen disallow <app>                      Take one app back
  screen off                                 Turn screen control off
  screen apps                                Show open apps by the names to use above
  revoke <name>                              Stop sharing a folder
  status                                     Show pairing and grants
  start                                      Connect and run what Clara asks, within your grants
`;

function flag(args: string[], name: string): boolean {
  const i = args.indexOf(name);
  if (i === -1) return false;
  args.splice(i, 1);
  return true;
}

function option(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  if (i === -1) return undefined;
  const [, value] = args.splice(i, 2);
  return value;
}

function afterDashes(args: string[]): string[] {
  const i = args.indexOf("--");
  return i === -1 ? [] : args.slice(i + 1);
}

export async function main(argv: string[], home = bridgeHome()): Promise<number> {
  const [command, ...args] = argv;
  switch (command) {
    case "pair": {
      const name = option(args, "--name");
      const [server, code] = args;
      if (!server || !code) break;
      const deviceId = await pair(home, server, code, name);
      console.log(`Paired as ${deviceId}. Share a folder with: clara-bridge grant <name> <folder>`);
      return 0;
    }
    case "grant": {
      const write = flag(args, "--write");
      const git = flag(args, "--git");
      const push = flag(args, "--push");
      const shell = flag(args, "--shell");
      const [name, folder] = args;
      if (!name || !folder) break;
      if (!/^[A-Za-z0-9._-]{1,64}$/.test(name)) throw new Error("Use a short name of letters, digits, dots, dashes or underscores.");
      // Windows shells hand over ~ as it is.
      const path = realpathSync.native(resolve(folder.replace(/^~(?=$|[\\/])/, () => homedir())));
      if (!statSync(path).isDirectory()) throw new Error(`${folder} isn't a folder.`);
      if (tooBroad(path, realpathSync.native(homedir()))) throw new Error("Share a project folder, not your whole disk or home folder.");
      const grants = await loadGrants(home);
      const prior = grants.roots.find((r) => r.name === name);
      const root: GrantedRoot = { name, path, write, git: git || push, gitPush: push, ...(shell ? { shell } : {}), commands: prior?.commands ?? [] };
      grants.roots = [...grants.roots.filter((r) => r.name !== name), root];
      await saveGrants(home, grants);
      console.log(`Shared ${path} as "${name}": read${write ? ", write" : ""}${root.git ? ", git" : ""}${push ? ", push" : ""}${shell ? ", shell" : ""}.`);
      if (shell) console.log("A shell can reach anything your account can, not only this folder. Clara asks you before each command that does more than look.");
      return 0;
    }
    case "allow":
    case "disallow": {
      const name = args[0];
      const cmd = afterDashes(args);
      if (!name || cmd.length === 0) break;
      const grants = await loadGrants(home);
      const root = grants.roots.find((r) => r.name === name);
      if (!root) throw new Error(`No shared folder named "${name}".`);
      const same = (c: string[]) => c.length === cmd.length && c.every((p, i) => p === cmd[i]);
      root.commands = root.commands.filter((c) => !same(c));
      if (command === "allow") root.commands.push(cmd);
      await saveGrants(home, grants);
      console.log(`${command === "allow" ? "Allowed" : "Removed"} in "${name}": ${cmd.join(" ")}`);
      return 0;
    }
    case "revoke": {
      const name = args[0];
      if (!name) break;
      const grants = await loadGrants(home);
      grants.roots = grants.roots.filter((r) => r.name !== name);
      await saveGrants(home, grants);
      console.log(`Stopped sharing "${name}".`);
      return 0;
    }
    case "status": {
      const identity = await loadIdentity(home);
      console.log(identity ? `Paired with ${identity.config.server} as ${identity.config.deviceId}.` : "Not paired.");
      const grants = await loadGrants(home);
      if (grants.roots.length === 0) console.log("No folders shared.");
      for (const r of grants.roots) {
        console.log(`- ${r.name}: ${r.path} (read${r.write ? ", write" : ""}${r.git ? ", git" : ""}${r.gitPush ? ", push" : ""}${r.shell ? ", shell" : ""})`);
        for (const c of r.commands) console.log(`    may run: ${c.join(" ")}`);
      }
      console.log(grants.screen ? `Screen control: ${grants.screen.apps.join(", ") || "on, no apps allowed"}` : "Screen control: off");
      return 0;
    }
    case "screen": {
      const anyway = flag(args, "--anyway");
      const [sub, ...rest] = args;
      const app = rest.join(" ").trim();
      if (sub === "apps") {
        for (const name of new Set((await screenDriver().windows()).map((w) => w.app))) console.log(name);
        return 0;
      }
      const grants = await loadGrants(home);
      const others = (grants.screen?.apps ?? []).filter((a) => !sameApp(a, app));
      if (sub === "allow" && app) {
        if (isSensitiveApp(app) && !anyway) {
          throw new Error(`${app} can open your passwords, settings or a command line. If you're sure, add --anyway.`);
        }
        grants.screen = { apps: [...others, app] };
        await saveGrants(home, grants);
        console.log(`Clara can use ${app} after you give her control in the chat. Move your mouse to make her stop.`);
        return 0;
      }
      if (sub === "disallow" && app) {
        if (grants.screen) grants.screen = { apps: others };
        await saveGrants(home, grants);
        console.log(`Clara can no longer use ${app}.`);
        return 0;
      }
      if (sub === "off") {
        delete grants.screen;
        await saveGrants(home, grants);
        console.log("Screen control is off.");
        return 0;
      }
      break;
    }
    case "start": {
      const controller = new AbortController();
      process.once("SIGINT", () => controller.abort());
      process.once("SIGTERM", () => controller.abort());
      console.log("Clara bridge running. Press Ctrl+C to stop.");
      await serve(home, { signal: controller.signal });
      return 0;
    }
  }
  console.log(USAGE);
  return command && command !== "help" && command !== "--help" ? 1 : 0;
}

const invokedDirectly = process.argv[1] && /clara-bridge|cli\.(ts|js|mjs)$/.test(process.argv[1]);
if (invokedDirectly) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e: unknown) => {
      console.error(e instanceof Error ? e.message : String(e));
      process.exit(1);
    },
  );
}
