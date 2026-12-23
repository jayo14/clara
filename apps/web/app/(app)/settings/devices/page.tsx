import { headers } from "next/headers";
import { listDevices } from "@shared/bridge/store";
import { getDb } from "@shared/db/client";
import { requireUser } from "@/lib/server";
import { type DeviceRow, DevicesManager } from "./devices-manager";

export const metadata = { title: "Devices" };

const ONLINE_WINDOW_MS = 90_000;

export default async function DevicesPage() {
  const user = await requireUser();
  const devices = await listDevices(await getDb(), user.userId);
  const now = Date.now();
  const rows: DeviceRow[] = devices.map((d) => ({
    id: d.id,
    name: d.name,
    platform: d.platform,
    online: d.lastSeenAt !== null && now - d.lastSeenAt.getTime() < ONLINE_WINDOW_MS,
    lastSeenAt: d.lastSeenAt?.toISOString() ?? null,
    screenApps: d.grants.screen?.apps ?? null,
    folders: d.grants.roots.map((r) => ({ name: r.name, write: r.write, git: r.git, push: r.gitPush, shell: r.shell ?? false, commands: r.commands.map((c) => c.join(" ")) })),
  }));
  const h = await headers();
  const server = process.env.CLARA_PUBLIC_URL ?? process.env.BETTER_AUTH_URL ?? `https://${h.get("host") ?? "your-clara-url"}`;
  return (
    <div className="flex flex-col gap-6">
      <div className="space-y-2">
        <h2 className="font-serif text-[26px]">Devices</h2>
        <p className="text-muted-foreground text-sm">
          Let Clara work on your own computer through the Clara bridge. On the computer itself, you choose each folder,
          what she may do in it, and each app she may see and use. She asks before she takes control of an app, before
          any command you haven't allowed, and before pushing code.
        </p>
      </div>
      <DevicesManager devices={rows} server={server} />
    </div>
  );
}
