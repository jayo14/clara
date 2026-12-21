"use client";

import { useState } from "react";
import type { GitHubConnection } from "../../../../../shared/github-auth";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

const SCOPES = ["read:user", "user:email", "repo"];

export function GitHubConnect({ connection }: { readonly connection: GitHubConnection }) {
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function connect() {
    setPending(true);
    setError(undefined);
    const result = await authClient.linkSocial({ provider: "github", scopes: SCOPES, callbackURL: "/settings/github" });
    if (result.error) {
      setPending(false);
      setError(result.error.message ?? "Connecting GitHub failed.");
    }
  }

  async function disconnect() {
    setPending(true);
    setError(undefined);
    const accounts = await authClient.listAccounts();
    const github = accounts.data?.find((a) => a.providerId === "github");
    if (!github) {
      window.location.reload();
      return;
    }
    const result = await authClient.unlinkAccount({ accountId: github.id });
    setPending(false);
    if (result.error) {
      setError(
        result.error.message?.includes("last account")
          ? "This is how you sign in to Clara, so it can't be removed. Add a password sign-in first."
          : (result.error.message ?? "Disconnecting GitHub failed."),
      );
      return;
    }
    window.location.reload();
  }

  return (
    <section className="space-y-3 rounded-lg border p-4">
      {connection.connected ? (
        <>
          <p className="font-medium">
            Connected
            {connection.canWrite ? null : <span className="ml-2 text-amber-600 text-xs">Repository access missing</span>}
          </p>
          <p className="text-muted-foreground text-sm">
            {connection.canWrite
              ? "Clara can work on any repository your GitHub account can push to."
              : "Reconnect to let Clara clone private repositories, push branches and open pull requests."}
          </p>
          <div className="flex gap-2">
            {connection.canWrite ? null : (
              <Button disabled={pending} onClick={connect}>
                Reconnect GitHub
              </Button>
            )}
            <Button disabled={pending} onClick={disconnect} variant="outline">
              Disconnect
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm">GitHub isn't connected.</p>
          <Button disabled={pending} onClick={connect}>
            Connect GitHub
          </Button>
        </>
      )}
      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
