"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { createPairingCodeAction, removeDeviceAction } from "./actions";

export interface DeviceRow {
  id: string;
  name: string;
  platform: string;
  online: boolean;
  lastSeenAt: string | null;
  /** Apps Clara may use there, or null while screen control is off. */
  screenApps: string[] | null;
  folders: { name: string; write: boolean; git: boolean; push: boolean; shell: boolean; commands: string[] }[];
}

function access(f: DeviceRow["folders"][number]): string {
  return ["read", f.write && "write", f.git && "git", f.push && "push", f.shell && "shell"].filter(Boolean).join(", ");
}

export function DevicesManager({ devices, server }: { readonly devices: DeviceRow[]; readonly server: string }) {
  const [pairing, setPairing] = useState<{ code: string; expiresAt: string }>();
  const [notice, setNotice] = useState<{ ok: boolean; message: string }>();
  const [pending, startTransition] = useTransition();

  return (
    <div className="space-y-6">
      {notice ? (
        <p className={notice.ok ? "text-sm" : "text-destructive text-sm"} role="status">
          {notice.message}
        </p>
      ) : null}

      <section className="space-y-3 rounded-[22px] border bg-card p-5">
        <h2 className="font-medium">Pair a computer</h2>
        <ol className="list-decimal space-y-1 pl-5 text-muted-foreground text-sm">
          <li>
            In Clara&apos;s folder, run <code className="text-foreground">npm run build:bridge</code> and then{" "}
            <code className="text-foreground">npm install -g ./apps/bridge</code>. On another computer, copy{" "}
            <code className="text-foreground">apps/bridge</code> there first. It needs Node 22 or later.
          </li>
          <li>Create a pairing code here and run the command it shows. The code works once, for 10 minutes.</li>
          <li>
            Share a folder: <code className="text-foreground">clara-bridge grant app ~/code/app --write --git</code>
          </li>
          <li>
            Allow commands if you want: <code className="text-foreground">clara-bridge allow app -- npm test</code>
          </li>
          <li>
            Let her use apps if you want: <code className="text-foreground">clara-bridge screen allow Notes</code>. She sees
            only the apps you allow, only after you approve it in the chat, and she stops when you move your mouse.
          </li>
          <li>
            Run <code className="text-foreground">clara-bridge start</code> while you want Clara to work there.
          </li>
        </ol>
        {pairing ? (
          <div className="space-y-1 rounded-[12px] bg-linen px-3.5 py-3">
            <p className="font-mono text-sm">
              clara-bridge pair {server} {pairing.code}
            </p>
            <p className="text-muted-foreground text-xs">Expires at {new Date(pairing.expiresAt).toLocaleTimeString()}.</p>
          </div>
        ) : null}
        <Button
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const r = await createPairingCodeAction();
              if (r.ok) {
                setPairing({ code: r.code, expiresAt: r.expiresAt });
                setNotice(undefined);
              } else setNotice({ ok: false, message: r.message });
            })
          }
        >
          {pairing ? "New code" : "Create pairing code"}
        </Button>
      </section>

      {devices.length === 0 ? (
        <p className="text-muted-foreground text-sm">No computers paired yet.</p>
      ) : (
        <ul className="divide-y divide-line-soft overflow-hidden rounded-[22px] border bg-card">
          {devices.map((d) => (
            <li className="space-y-2 px-4 py-3" key={d.id}>
              <div className="flex items-center gap-3">
                <span className={d.online ? "size-2 rounded-full bg-live" : "size-2 rounded-full bg-muted-foreground/40"} />
                <span className="font-medium">{d.name}</span>
                <span className="text-muted-foreground text-xs">
                  {d.online ? "Connected" : d.lastSeenAt ? `Last seen ${new Date(d.lastSeenAt).toLocaleString()}` : "Never connected"}
                </span>
                <Button
                  className="ml-auto"
                  disabled={pending}
                  onClick={() => {
                    if (window.confirm(`Remove ${d.name}? Clara stops reaching it at once.`)) {
                      startTransition(async () => setNotice(await removeDeviceAction(d.id)));
                    }
                  }}
                  size="sm"
                  variant="outline"
                >
                  Remove
                </Button>
              </div>
              {d.folders.length === 0 ? (
                <p className="text-muted-foreground text-sm">No folders shared. Share one on the computer with clara-bridge grant.</p>
              ) : (
                <ul className="space-y-1 text-sm">
                  {d.folders.map((f) => (
                    <li key={f.name}>
                      <span className="font-medium">{f.name}</span> <span className="text-muted-foreground">({access(f)})</span>
                      {f.commands.length > 0 ? <span className="text-muted-foreground"> · may run {f.commands.join("; ")}</span> : null}
                    </li>
                  ))}
                </ul>
              )}
              {d.screenApps ? (
                <p className="text-sm">
                  <span className="font-medium">Apps</span>{" "}
                  <span className="text-muted-foreground">{d.screenApps.length > 0 ? d.screenApps.join(", ") : "none allowed yet"}</span>
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
