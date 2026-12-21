"use client";

import { useState } from "react";
import { type ConnectorId, googleScopesFor } from "../../../../../shared/connectors/catalog";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

export interface ConnectorRow {
  id: ConnectorId;
  title: string;
  summary: string;
  mode: "google" | "vercel-connect" | "unavailable";
  connected: boolean;
}

export function ConnectionsList({ rows, googleLinked }: { readonly rows: ConnectorRow[]; readonly googleLinked: boolean }) {
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState<string>();

  async function connectGoogle(id: ConnectorId) {
    setPending(id);
    setError(undefined);
    // Ask for this service plus what's already granted, so reconnecting never drops a service.
    const keep = rows.filter((r) => r.mode === "google" && r.connected).map((r) => r.id);
    const result = await authClient.linkSocial({
      provider: "google",
      scopes: googleScopesFor([...keep, id]),
      callbackURL: "/settings/connections",
    });
    if (result.error) {
      setPending(undefined);
      setError(result.error.message ?? "Connecting Google failed.");
    }
  }

  async function disconnectGoogle() {
    setPending("google");
    setError(undefined);
    const accounts = await authClient.listAccounts();
    const google = accounts.data?.find((a) => a.providerId === "google");
    if (!google) {
      window.location.reload();
      return;
    }
    const result = await authClient.unlinkAccount({ accountId: google.id });
    setPending(undefined);
    if (result.error) {
      setError(result.error.message ?? "Disconnecting Google failed.");
      return;
    }
    window.location.reload();
  }

  return (
    <div className="space-y-4">
      <ul className="divide-y rounded-lg border">
        {rows.map((r) => (
          <li className="flex items-center gap-4 px-4 py-3" key={r.id}>
            <div className="min-w-0 flex-1">
              <p className="font-medium">
                {r.title}
                <Status row={r} />
              </p>
              <p className="text-muted-foreground text-sm">{r.summary}</p>
            </div>
            {r.mode === "google" && !r.connected ? (
              <Button disabled={pending !== undefined} onClick={() => void connectGoogle(r.id)} size="sm">
                Connect
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {googleLinked ? (
        <div className="flex items-center justify-between gap-4 rounded-lg border px-4 py-3 text-sm">
          <span className="text-muted-foreground">Gmail, Drive and Calendar share one Google connection.</span>
          <Button disabled={pending !== undefined} onClick={() => void disconnectGoogle()} size="sm" variant="outline">
            Disconnect Google
          </Button>
        </div>
      ) : null}
      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function Status({ row }: { readonly row: ConnectorRow }) {
  const [label, tone] =
    row.mode === "unavailable"
      ? ["Not set up on this deployment", "text-muted-foreground"]
      : row.mode === "vercel-connect"
        ? ["Signs in the first time Clara uses it", "text-muted-foreground"]
        : row.connected
          ? ["Connected", "text-green-700 dark:text-green-400"]
          : ["Not connected", "text-muted-foreground"];
  return <span className={`ml-2 font-normal text-xs ${tone}`}>{label}</span>;
}
