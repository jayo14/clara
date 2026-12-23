"use client";

import { useState, useTransition, type FormEvent } from "react";
import type { KeySettings } from "@shared/key-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { preferProviderAction, removeKeyAction, saveKeyAction } from "./actions";

interface ProviderOption {
  id: string;
  label: string;
  hint: string;
  docsUrl: string;
  free: boolean;
}

export function KeysManager({
  providers,
  settings,
}: {
  readonly providers: readonly ProviderOption[];
  readonly settings: KeySettings;
}) {
  const [notice, setNotice] = useState<{ ok: boolean; message: string }>();
  const [pending, startTransition] = useTransition();

  const run = (action: () => Promise<{ ok: boolean; message: string }>) =>
    startTransition(async () => setNotice(await action()));

  function onSave(provider: string) {
    return (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const form = event.currentTarget;
      const key = String(new FormData(form).get("key") ?? "");
      run(async () => {
        const result = await saveKeyAction(provider, key);
        if (result.ok) form.reset();
        return result;
      });
    };
  }

  return (
    <div className="space-y-4">
      {settings.localModel ? (
        <section className="flex items-start justify-between gap-4 rounded-[22px] border bg-card p-5">
          <div>
            <h2 className="font-medium">
              On this machine
              <FreeTag />
              {settings.active === "local" ? <span className="ml-2 text-muted-foreground text-xs">In use</span> : null}
            </h2>
            <p className="text-muted-foreground text-sm">{settings.localModel}. Prompts stay on the machine that runs Clara.</p>
          </div>
          {settings.active === "local" ? null : (
            <Button disabled={pending} onClick={() => run(() => preferProviderAction("local"))} size="sm" variant="outline">
              Use this
            </Button>
          )}
        </section>
      ) : null}
      {settings.keys.length === 0 && !settings.localModel ? (
        <p className="rounded-[16px] border border-honey-line bg-honey px-4 py-3 text-honey-ink text-sm">
          Add a key to start. Gemini is free and takes about a minute. A Vercel AI Gateway key gives Clara every paid model with one key.
        </p>
      ) : null}
      {notice ? (
        <p className={notice.ok ? "text-sm" : "text-destructive text-sm"} role="status">
          {notice.message}
        </p>
      ) : null}
      {providers.map((provider) => {
        const saved = settings.keys.find((k) => k.provider === provider.id);
        const active = settings.active === provider.id;
        return (
          <section className="space-y-3 rounded-[22px] border bg-card p-5" key={provider.id}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-medium">
                  {provider.label}
                  {provider.free ? <FreeTag /> : null}
                  {active ? <span className="ml-2 text-muted-foreground text-xs">In use</span> : null}
                </h2>
                <p className="text-muted-foreground text-sm">{provider.hint}</p>
                {saved ? (
                  <p className="mt-1 text-muted-foreground text-xs">
                    Saved key ending in {saved.last4}
                    {saved.lastUsedAt ? `, last used ${new Date(saved.lastUsedAt).toLocaleString()}` : ", not used yet"}
                  </p>
                ) : null}
              </div>
              {saved ? (
                <div className="flex shrink-0 gap-2">
                  {active ? null : (
                    <Button disabled={pending} onClick={() => run(() => preferProviderAction(provider.id))} size="sm" variant="outline">
                      Use this
                    </Button>
                  )}
                  <Button disabled={pending} onClick={() => run(() => removeKeyAction(provider.id))} size="sm" variant="ghost">
                    Remove
                  </Button>
                </div>
              ) : null}
            </div>
            <form className="flex gap-2" onSubmit={onSave(provider.id)}>
              <Input
                aria-label={`${provider.label} API key`}
                autoComplete="off"
                name="key"
                placeholder={saved ? "Paste a new key to replace it" : "Paste your API key"}
                required
                spellCheck={false}
                type="password"
              />
              <Button disabled={pending} type="submit">
                {saved ? "Replace" : "Save"}
              </Button>
            </form>
            <a className="text-muted-foreground text-xs underline underline-offset-4" href={provider.docsUrl} rel="noreferrer" target="_blank">
              Where do I get a {provider.label} key?
            </a>
          </section>
        );
      })}
    </div>
  );
}

function FreeTag() {
  return <span className="ml-2 rounded-full border border-honey-line bg-honey px-2 py-0.5 text-honey-ink text-xs">Free</span>;
}
