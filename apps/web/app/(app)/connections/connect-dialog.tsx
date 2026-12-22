"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import type { App } from "@shared/connectors/apps";
import { googleScopesFor, isConnectorId } from "@shared/connectors/catalog";
import type { GitHubSettings } from "@shared/connectors/settings";
import type { AppStatus } from "@shared/connectors/status";
import type { RepoSummary } from "@shared/github";
import { ClaraTimes } from "@/components/clara/app-badge";
import { Icon } from "@/components/clara/icons";
import { Label, pillClass } from "@/components/clara/ui";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { requestConnectorAction, saveGitHubSettingsAction } from "./actions";
import { smallButton } from "./connections-view";

type Step = "permissions" | "waiting" | "scope" | "done";

const primaryButton = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-primary bg-primary px-4.5 py-2.25 font-semibold text-[13.5px] text-white hover:bg-primary/90 disabled:opacity-60";
const row = "flex items-center gap-3 text-[14px]";
const FINISHED = "/connections/finished";
const GITHUB_SCOPES = ["read:user", "user:email", "repo"];
const HAT: Record<string, string> = { developer: "through the Developer hat" };

export function ConnectDialog({
  app,
  status,
  start,
  settings,
  requested,
  googleConnected,
}: {
  readonly app: App;
  readonly status: AppStatus;
  readonly start?: Step;
  readonly settings: GitHubSettings | null;
  readonly requested: boolean;
  /** Google services already granted, so connecting one more never drops the others. */
  readonly googleConnected: readonly string[];
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const popup = useRef<Window | null>(null);
  const [step, setStep] = useState<Step>(start ?? (status.state === "connected" ? "done" : "permissions"));
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(settings);
  const isGitHub = status.mode === "github";
  const signsInHere = isGitHub || status.mode === "google";
  const steps = isGitHub ? 3 : 2;
  const wasConnected = status.state === "connected";
  const close = useCallback(() => router.push("/connections", { scroll: false }), [router]);

  useEffect(() => dialog.current?.showModal(), []);

  /** Opens the app's own sign-in. A window opened inside the click isn't blocked. */
  const signIn = useCallback(async () => {
    setError(undefined);
    popup.current = window.open("about:blank", "clara-connect", "width=620,height=760");
    setStep("waiting");
    const ids = [...googleConnected, app.id].filter(isConnectorId);
    const result = await authClient.linkSocial({
      provider: isGitHub ? "github" : "google",
      scopes: isGitHub ? GITHUB_SCOPES : googleScopesFor(ids),
      callbackURL: popup.current ? FINISHED : `/connections/${app.id}${isGitHub ? "?step=scope" : ""}`,
      disableRedirect: true,
    });
    if (result.error || !result.data?.url) {
      popup.current?.close();
      setStep("permissions");
      setError(result.error?.message ?? `Connecting ${app.name} failed.`);
      return;
    }
    if (popup.current) popup.current.location.href = result.data.url;
    else window.location.assign(result.data.url);
  }, [app, googleConnected, isGitHub]);

  const check = useCallback(async () => {
    const response = await fetch("/api/connections/status", { cache: "no-store" });
    if (!response.ok) return false;
    const { statuses } = (await response.json()) as { statuses: AppStatus[] };
    if (statuses.find((s) => s.id === app.id)?.state !== "connected") return false;
    popup.current?.close();
    setStep(isGitHub ? "scope" : "done");
    router.refresh();
    return true;
  }, [app.id, isGitHub, router]);

  useEffect(() => {
    if (step !== "waiting") return;
    const timer = setInterval(() => void check().catch(() => {}), 2000);
    return () => clearInterval(timer);
  }, [step, check]);

  async function disconnect() {
    setError(undefined);
    const provider = isGitHub ? "github" : "google";
    const accounts = await authClient.listAccounts();
    const linked = accounts.data?.find((a) => a.providerId === provider);
    const result = linked ? await authClient.unlinkAccount({ accountId: linked.id }) : null;
    if (result?.error) {
      setError(result.error.message?.includes("last account") ? "This is how you sign in to Clara, so it can't be removed. Set a password first." : (result.error.message ?? "Disconnecting failed."));
      return;
    }
    router.refresh();
    close();
  }

  return (
    <dialog
      aria-label={`Connect ${app.name}`}
      className={cn(
        "m-auto max-h-[96dvh] w-140 max-w-[92%] overflow-y-auto rounded-[32px] bg-card p-7 text-foreground shadow-[0_30px_80px_rgba(20,41,31,.35)] backdrop:bg-[rgba(27,31,26,.45)]",
        step === "scope" && "w-150",
      )}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
      ref={dialog}
    >
      <div className="flex flex-col gap-4.5">
        {step === "permissions" ? (
          <>
            {signsInHere && !wasConnected ? <StepLine now={1} of={steps} /> : null}
            <Head app={app} title={wasConnected ? `What Clara can do in ${app.name}` : app.access ? `Connect ${app.name} to Clara` : `${app.name} isn't ready yet`}>
              {app.access
                ? `Clara will use it ${HAT[app.access.hat] ?? "herself"}. You stay in control of every step.`
                : `There's no official way in for an assistant like Clara yet, so she can't use ${app.name}. Ask for it and it goes on this Clara's list.`}
            </Head>
            {app.access ? (
              <>
                <Panel title="What Clara can do">
                  <Permission kind="Read">{app.access.read}</Permission>
                  {app.access.write ? <Permission kind="Write">{app.access.write}</Permission> : null}
                  <Permission kind="Asks first">{app.access.asks}</Permission>
                </Panel>
                <div className="flex gap-2.5 px-1 text-[13.5px] text-ink-mid leading-[1.45]">
                  <b aria-hidden="true" className="text-[#A03A2A]">
                    ✕
                  </b>
                  <span>{app.access.never}</span>
                </div>
              </>
            ) : null}
            {status.mode === "unavailable" ? (
              <p className="rounded-[16px] border border-honey-line bg-honey px-4 py-3 text-[13.5px] text-honey-ink leading-[1.45]">
                {app.name} isn't set up on this Clara yet. Whoever runs it adds the credentials listed in .env.example.
              </p>
            ) : null}
            <Actions>
              {wasConnected && signsInHere ? (
                <button className={smallButton} onClick={() => void disconnect()} type="button">
                  Disconnect{isGitHub ? "" : " Google"}
                </button>
              ) : (
                <button className={smallButton} onClick={close} type="button">
                  Cancel
                </button>
              )}
              {wasConnected ? (
                <button className={primaryButton} onClick={close} type="button">
                  Done
                </button>
              ) : signsInHere ? (
                <button className={primaryButton} onClick={() => void signIn()} type="button">
                  Continue to {isGitHub ? "GitHub" : "Google"}
                  <Icon name="external" size={15} />
                </button>
              ) : status.mode === "vercel-connect" ? (
                <a className={primaryButton} href={`/?prompt=${encodeURIComponent(app.access?.tryIt[0] ?? `Use ${app.name}`)}`}>
                  Try it in a chat
                </a>
              ) : status.mode === "none" ? (
                <button
                  className={primaryButton}
                  disabled={requested}
                  onClick={() => void requestConnectorAction(app.name).then((r) => (r.ok ? router.refresh() : setError(r.message)))}
                  type="button"
                >
                  {requested ? "Requested" : "Request it"}
                </button>
              ) : null}
            </Actions>
            {!wasConnected && (signsInHere || status.mode === "vercel-connect") ? (
              <span className="-mt-1.5 text-center text-[12px] text-faint">
                {signsInHere
                  ? `You sign in on ${isGitHub ? "GitHub" : "Google"} itself. Clara never sees your password.`
                  : `You sign in on ${app.name} itself the first time Clara uses it. She never sees your password.`}
              </span>
            ) : null}
            {wasConnected && status.mode === "google" ? <span className="-mt-1.5 text-center text-[12px] text-faint">Your Google apps share one sign-in, so disconnecting removes them all.</span> : null}
          </>
        ) : null}

        {step === "waiting" ? (
          <>
            <StepLine now={2} of={steps} />
            <Head app={app} between="···" title={`Waiting for ${isGitHub ? "GitHub" : "Google"}`}>
              A new window opened so you can approve access. Come back here when you are done. This page updates by itself.
            </Head>
            <Panel title="Progress">
              <div className={row}>
                <span className="inline-flex size-5.5 items-center justify-center rounded-full bg-primary text-white">
                  <Icon name="check" size={13} weight={2.6} />
                </span>
                Opened {isGitHub ? "GitHub" : "Google"} in a new window
              </div>
              <div className={row}>
                <span className="box-content inline-flex size-5.5 animate-live items-center justify-center rounded-full border-2 border-live motion-reduce:animate-none">
                  <span className="size-2 rounded-full bg-live" />
                </span>
                Waiting for your approval
              </div>
              <div className={cn(row, "text-faint")}>
                <span className="inline-block size-5.5 rounded-full border-2 border-[#D9D2BD]" />
                {isGitHub ? "Choose what Clara can see" : "Ready to use"}
              </div>
            </Panel>
            <Actions>
              <button className={smallButton} onClick={close} type="button">
                Cancel
              </button>
              <span className="flex flex-wrap gap-2.5">
                <button className={smallButton} onClick={() => void signIn()} type="button">
                  Open the window again
                  <Icon name="external" size={15} />
                </button>
                <button
                  className={primaryButton}
                  onClick={() => void check().then((ok) => setError(ok ? undefined : `${app.name} hasn't confirmed yet. Finish in the other window, then try again.`))}
                  type="button"
                >
                  I approved it
                </button>
              </span>
            </Actions>
          </>
        ) : null}

        {step === "scope" ? (
          <GitHubScope
            manage={wasConnected}
            onBack={() => (wasConnected ? setStep("done") : setStep("permissions"))}
            onDisconnect={() => void disconnect()}
            onSaved={(next) => {
              setSaved(next);
              setStep("done");
              router.refresh();
            }}
            settings={saved}
          />
        ) : null}

        {step === "done" ? (
          <>
            <div className="flex flex-col items-center gap-3.5 text-center">
              <span className="flex items-center gap-3.5">
                <span className="inline-flex size-14 items-center justify-center rounded-full bg-primary text-white">
                  <Icon name="check" size={28} weight={2.6} />
                </span>
                <ClaraTimes app={app} large />
              </span>
              <h2 className="font-serif text-[32px]">Clara × {app.name} is connected</h2>
              <span className="max-w-105 text-[14px] text-muted-foreground leading-[1.5]">
                {isGitHub
                  ? `The Developer hat can now work in ${!saved || saved.repoScope === "all" ? "all your repositories" : `${saved.repos.length} ${saved.repos.length === 1 ? "repository" : "repositories"}`}. Pushes and pull requests will ask you first.`
                  : `Clara can use it from your next message. ${app.access?.never ?? ""}`}
              </span>
            </div>
            {app.access ? (
              <Panel title="Try it now">
                {app.access.tryIt.map((t) => {
                  const text = t.replace("{repo}", saved?.repos[0] ?? "my latest repository");
                  return (
                    <a className={cn(pillClass, "justify-start rounded-[16px] px-3.5 py-2.5 hover:border-primary")} href={`/?prompt=${encodeURIComponent(text)}`} key={t}>
                      {text}
                    </a>
                  );
                })}
              </Panel>
            ) : null}
            <Actions>
              <button className={smallButton} onClick={() => setStep(isGitHub ? "scope" : "permissions")} type="button">
                Manage permissions
              </button>
              <button className={primaryButton} onClick={close} type="button">
                Done
              </button>
            </Actions>
          </>
        ) : null}
        {error ? (
          <p className="text-center text-[13px] text-rose-ink" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </dialog>
  );
}

const StepLine = ({ now, of }: { readonly now: number; readonly of: number }) => (
  <span className="text-center text-[12px] text-faint">
    Step {now} of {of}
  </span>
);

const Actions = ({ children }: { readonly children: ReactNode }) => <div className="flex flex-wrap items-center justify-between gap-2.5">{children}</div>;

function Head({ app, between, title, children }: { readonly app: App; readonly between?: string; readonly title: string; readonly children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <ClaraTimes app={app} between={between} large />
      <h2 className="font-serif text-[30px] leading-[1.15]">{title}</h2>
      <span className="max-w-110 text-[14px] text-muted-foreground leading-[1.5]">{children}</span>
    </div>
  );
}

function Panel({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2.75 rounded-[20px] bg-panel px-4.5 py-4">
      <Label>{title}</Label>
      {children}
    </div>
  );
}

function Permission({ kind, children }: { readonly kind: "Read" | "Write" | "Asks first"; readonly children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 text-[14px] leading-[1.4]">
      <span className={cn("flex-[0_0_74px] rounded-full py-1 text-center font-semibold text-[12px]", kind === "Asks first" ? "bg-honey text-honey-ink" : "bg-sage text-primary")}>{kind}</span>
      <span>{children}</span>
    </div>
  );
}

function pushedWhen(iso: string | null): string {
  if (!iso) return "never pushed";
  const day = 86_400_000;
  const at = new Date(iso);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / day);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return at.toLocaleDateString("en", { weekday: "long" });
  if (days < 14) return "last week";
  return at.toLocaleDateString("en", { month: "short", day: "numeric", year: days > 300 ? "numeric" : undefined });
}

function GitHubScope({
  settings,
  manage,
  onBack,
  onDisconnect,
  onSaved,
}: {
  readonly settings: GitHubSettings | null;
  readonly manage: boolean;
  readonly onBack: () => void;
  readonly onDisconnect: () => void;
  readonly onSaved: (settings: GitHubSettings) => void;
}) {
  const [repos, setRepos] = useState<readonly RepoSummary[]>();
  const [scope, setScope] = useState<"all" | "selected">(settings?.repoScope ?? "selected");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set(settings?.repos));
  const [askBeforeComment, setAskBeforeComment] = useState(settings?.askBeforeComment ?? true);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    void fetch("/api/connections/github/repos", { cache: "no-store" })
      .then(async (r) => {
        const body = (await r.json()) as { repos?: RepoSummary[]; error?: string };
        if (!live) return;
        if (body.repos) setRepos(body.repos);
        else setError(body.error);
      })
      .catch(() => live && setError("GitHub didn't answer. Try again in a moment."));
    return () => {
      live = false;
    };
  }, []);

  async function save() {
    setSaving(true);
    const next: GitHubSettings = { repoScope: scope, repos: scope === "selected" ? [...picked] : [], askBeforeComment };
    const result = await saveGitHubSettingsAction(next);
    setSaving(false);
    if (result.ok) onSaved(next);
    else setError(result.message);
  }

  const shown = repos?.filter((r) => r.full_name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <>
      {manage ? null : <StepLine now={3} of={3} />}
      <div className="flex flex-col gap-1.5 text-center">
        <h2 className="font-serif text-[28px]">Choose what Clara can see</h2>
        <span className="text-[14px] text-muted-foreground">You can change this any time in Connections.</span>
      </div>
      <div className="flex gap-2.5" role="radiogroup" aria-label="Repositories">
        <Choice checked={scope === "selected"} label="Only selected" note="Recommended" onPick={() => setScope("selected")} />
        <Choice checked={scope === "all"} label="All repositories" note="Present and future" onPick={() => setScope("all")} />
      </div>
      {scope === "selected" ? (
        <div className="rounded-[20px] border bg-card px-4 pt-1.5 pb-1">
          {repos && repos.length > 8 ? (
            <input aria-label="Search repositories" className="w-full bg-transparent px-1 py-2 text-[14px] outline-none" onChange={(e) => setQuery(e.target.value)} placeholder="Search repositories" type="search" value={query} />
          ) : null}
          <div className="max-h-44 overflow-y-auto">
            {shown?.map((r) => {
              const on = picked.has(r.full_name);
              return (
                <label className="flex cursor-pointer items-center gap-3 border-line-soft border-t px-1 py-2.25 text-[14px] has-focus-visible:bg-panel" key={r.full_name}>
                  <input
                    checked={on}
                    className="sr-only"
                    onChange={() => {
                      const next = new Set(picked);
                      if (on) next.delete(r.full_name);
                      else next.add(r.full_name);
                      setPicked(next);
                    }}
                    type="checkbox"
                  />
                  <span className={cn("inline-flex size-5 flex-none items-center justify-center rounded-[6px]", on ? "bg-primary text-white" : "box-border border-2 border-line-strong")}>
                    {on ? <Icon name="check" size={13} weight={2.6} /> : null}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium">{r.full_name}</span>
                  <span className="text-[12.5px] text-muted-foreground">
                    {r.private ? "Private" : "Public"} · {pushedWhen(r.pushed_at)}
                  </span>
                </label>
              );
            })}
            {!repos && !error ? <p className="px-1 py-3 text-[14px] text-muted-foreground">Asking GitHub for your repositories.</p> : null}
            {shown?.length === 0 ? <p className="px-1 py-3 text-[14px] text-muted-foreground">No repositories match.</p> : null}
          </div>
        </div>
      ) : null}
      <Panel title="Ask me before">
        <Toggle label="Pushing a branch" locked on />
        <Toggle label="Opening a pull request" locked on />
        <Toggle label="Commenting on issues" on={askBeforeComment} onChange={setAskBeforeComment} />
      </Panel>
      {error ? (
        <p className="text-center text-[13px] text-rose-ink" role="alert">
          {error}
        </p>
      ) : null}
      <Actions>
        <span className="flex gap-2.5">
          <button className={smallButton} onClick={onBack} type="button">
            Back
          </button>
          {manage ? (
            <button className={smallButton} onClick={onDisconnect} type="button">
              Disconnect
            </button>
          ) : null}
        </span>
        <button className={primaryButton} disabled={saving} onClick={() => void save()} type="button">
          {manage ? "Save" : "Finish connecting"}
        </button>
      </Actions>
    </>
  );
}

function Choice({ checked, label, note, onPick }: { readonly checked: boolean; readonly label: string; readonly note: string; readonly onPick: () => void }) {
  return (
    <label className={cn("flex flex-1 cursor-pointer items-center gap-2.5 rounded-[16px] px-3.5 py-2.75 has-focus-visible:ring-4 has-focus-visible:ring-ring/12", checked ? "border-2 border-primary bg-[#F3F7EF]" : "border border-line-pill bg-card")}>
      <input checked={checked} className="sr-only" name="repo-scope" onChange={onPick} type="radio" />
      <span className={cn("box-content inline-flex size-4.5 flex-none items-center justify-center rounded-full border-2", checked ? "border-primary" : "border-line-strong")}>{checked ? <span className="size-2 rounded-full bg-primary" /> : null}</span>
      <span className="flex flex-col text-[13.5px] leading-[1.3]">
        <b className="font-bold">{label}</b>
        <span className="text-[12.5px] text-muted-foreground">{note}</span>
      </span>
    </label>
  );
}

function Toggle({ label, on, locked, onChange }: { readonly label: string; readonly on: boolean; readonly locked?: boolean; readonly onChange?: (on: boolean) => void }) {
  return (
    <label className={row} title={locked ? "Always on. Clara can't do this without asking you." : undefined}>
      <span className="flex-1">{label}</span>
      <input checked={on} className="peer sr-only" disabled={locked} onChange={(e) => onChange?.(e.target.checked)} role="switch" type="checkbox" />
      <span className={cn("relative h-6 w-10 flex-none rounded-full peer-focus-visible:ring-4 peer-focus-visible:ring-ring/12", on ? "bg-primary" : "bg-[#D9D2BD]", locked ? "cursor-not-allowed" : "cursor-pointer")}>
        <span className={cn("absolute top-0.75 size-4.5 rounded-full bg-white", on ? "right-0.75" : "left-0.75")} />
      </span>
    </label>
  );
}
