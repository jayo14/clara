"use client";

import { useState } from "react";
import { HatAvatar } from "@/components/clara/hat";
import { callLines, messagesOfRun } from "@/lib/activity";
import { parsePatch } from "@/lib/patch";
import { signalRun } from "@/lib/use-work";
import type { ChangeView } from "@/lib/work-types";
import { cn } from "@/lib/utils";
import { PatchTable } from "../patch";
import { standing, useTask } from "../session";
import { Bubble, Thread } from "../thread";
import { Action, ActionLink, ChatColumn, Empty, SurfaceHeader, WorkCard } from "./shell";
import { messagesAfterCall, Transcript } from "./transcript";

type Tab = "changes" | "tests" | "commits";
type ChangedFile = ChangeView["files"][number];

export function CodeWork() {
  const task = useTask();
  const { runs, changes } = task.work;
  const [tab, setTab] = useState<Tab>("changes");
  const [repo, setRepo] = useState<string>();
  const [path, setPath] = useState<string>();
  const [all, setAll] = useState(false);
  const [notice, setNotice] = useState<string>();
  const [told, setTold] = useState<readonly string[]>([]);

  const run = runs.findLast((r) => r.target === "developer");
  const messages = run ? messagesOfRun(task.agents, run) : [];
  const calls = callLines(messages.length > 0 ? messages : task.messages);
  const tests = calls.filter((c) => /^\d+ (passed|failed)$/.test(c.note));
  const lastTest = tests.at(-1);
  const change = changes.find((c) => c.repo === repo) ?? changes[0];
  const file = change?.files.find((f) => f.path === path) ?? change?.files[0];
  const pushed = change && change.pushedHead === change.head;

  const steer = async (text: string) => {
    if (run?.status !== "running" || !task.id) return task.send(text);
    const error = await signalRun(task.id, run.callId, { type: "note", assignmentId: run.assignmentId, text });
    if (error) setNotice(error);
    // Shown at once; it becomes part of the engineer's own conversation when it is read.
    else setTold((t) => [...t, text]);
  };
  const seen = messages.flatMap((m) => (m.role === "user" ? m.parts.flatMap((p) => (p.type === "text" ? [p.text] : [])) : []));

  return (
    <>
      <ChatColumn onSend={steer} placeholder="Steer the Software engineer" standing={standing(task, { working: "Coding" })}>
        {run ? (
          <>
            <div className="flex flex-none items-center gap-3 rounded-[18px] bg-linen px-3.5 py-3">
              <HatAvatar hat="developer" size={34} />
              <span className="min-w-0 text-[13px] leading-[1.45]">
                <b className="text-muted-foreground">Handed over by Clara</b>
                <br />
                <span className="line-clamp-6">{run.objective}</span>
              </span>
            </div>
            <Transcript hat="developer" messages={messages} />
            {told
              .filter((t) => !seen.some((s) => s.endsWith(t)))
              .map((t, i) => (
                <Bubble key={`${i}-${t}`} pending size="narrow">
                  {t}
                </Bubble>
              ))}
            <Thread messages={messagesAfterCall(task.messages, run.callId)} size="narrow" />
          </>
        ) : (
          <Thread hat="developer" size="narrow" />
        )}
        {change && !pushed && task.asks.length === 0 ? (
          <div className="flex-none rounded-[16px] border border-honey-line bg-honey px-3.5 py-2.5 text-[13px] text-honey-ink leading-[1.4]">Pushing and opening a PR asks for your approval first.</div>
        ) : null}
      </ChatColumn>
      <WorkCard
        header={
          <SurfaceHeader surface="code">
            {change && pushed ? (
              <ActionLink href={`https://github.dev/${change.repo}/tree/${change.branch}`} rel="noreferrer" target="_blank">
                Open in editor
              </ActionLink>
            ) : change ? (
              <Action onClick={() => setNotice("Push the branch first, then it opens in GitHub's editor.")}>Open in editor</Action>
            ) : null}
          </SurfaceHeader>
        }
      >
        {change ? (
          <>
            <div className="flex flex-none flex-wrap gap-1.5 px-3.5 pt-3" role="tablist">
              <TabButton id="changes" label={`Changes · ${change.files.length}`} now={tab} pick={setTab} />
              <TabButton id="tests" label="Tests" now={tab} pick={setTab} />
              <TabButton id="commits" label={`Commits · ${change.commits.length}`} now={tab} pick={setTab} />
              {changes.length > 1 ? (
                <select aria-label="Repository" className="ml-auto rounded-full border border-line-pill bg-card px-3 text-[13px]" onChange={(e) => setRepo(e.target.value)} value={change.repo}>
                  {changes.map((c) => (
                    <option key={c.repo}>{c.repo}</option>
                  ))}
                </select>
              ) : null}
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3.5 py-3">
              {tab === "changes" ? (
                <>
                  <div className="flex-none rounded-[18px] border border-line-soft p-1.25">
                    {change.files.map((f) => (
                      <button
                        aria-pressed={f === file}
                        className={cn("flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2.25 text-left font-mono text-[12.5px] leading-[15px]", f === file && !all ? "bg-[#EEE9D9]" : "hover:bg-panel-soft")}
                        key={f.path}
                        onClick={() => {
                          setPath(f.path);
                          setAll(false);
                        }}
                        type="button"
                      >
                        <span className="min-w-0 flex-1 truncate">{f.path}</span>
                        <span className="text-[#1F6B3A]">+{f.additions}</span>
                        <span className="text-[#A03A2A]">−{f.deletions}</span>
                      </button>
                    ))}
                  </div>
                  {(all ? change.files : file ? [file] : []).map((f) => (
                    <Diff file={f} key={f.path} />
                  ))}
                </>
              ) : tab === "tests" ? (
                tests.length === 0 ? (
                  <p className="px-1 text-[13px] text-muted-foreground">No tests have run in this task yet.</p>
                ) : (
                  [...tests].reverse().map((t) => (
                    <div className="flex-none overflow-hidden rounded-[18px] border" key={t.callId}>
                      <div className="flex justify-between gap-3 bg-panel px-3.5 py-2.25 text-[12.5px]">
                        <span className="min-w-0 truncate font-mono font-semibold">{t.target}</span>
                        <span className={t.state === "failed" ? "text-rose-ink" : "text-primary"}>{t.note}</span>
                      </div>
                      <pre className="overflow-x-auto bg-terminal px-3.5 py-2.5 font-mono text-[12.5px] text-terminal-ink leading-[1.65]">{t.output.join("\n")}</pre>
                    </div>
                  ))
                )
              ) : (
                <ol className="flex-none rounded-[18px] border border-line-soft p-1.25">
                  {change.commits.map((c) => (
                    <li className="flex items-center gap-2.5 px-3 py-2.25 text-[13px]" key={c.sha}>
                      <span className="font-mono text-[12.5px] text-muted-foreground">{c.sha.slice(0, 7)}</span>
                      <span className="min-w-0 flex-1 truncate">{c.message}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
            <div className="flex flex-none flex-wrap items-center gap-2.5 border-line-soft border-t px-3.5 py-3">
              <span className="max-w-60 truncate rounded-[8px] bg-linen px-2.25 py-1 font-mono text-[12.5px]">{change.branch}</span>
              <span aria-live="polite" className="min-w-40 flex-1 text-[13px] text-ink-mid">
                {notice ??
                  [`${change.commits.length} ${change.commits.length === 1 ? "commit" : "commits"} ahead of ${change.base}`, lastTest ? (lastTest.state === "failed" ? "tests fail" : "tests pass") : ""].filter(Boolean).join(" · ")}
              </span>
              <Action
                aria-pressed={all}
                onClick={() => {
                  setTab("changes");
                  setAll(!all);
                }}
              >
                {all ? "One file" : "Review diff"}
              </Action>
              {change.pullUrl ? (
                <ActionLink href={change.pullUrl} primary rel="noreferrer" target="_blank">
                  View pull request
                </ActionLink>
              ) : (
                <Action disabled={task.busy || task.asks.length > 0} onClick={() => void task.send(`Open a pull request for ${change.branch} in ${change.repo}.`)} primary>
                  Create pull request
                </Action>
              )}
            </div>
          </>
        ) : (
          <Empty title="No code changes yet">When Clara works in one of your repositories, each commit's diff shows here before anything is pushed.</Empty>
        )}
      </WorkCard>
    </>
  );
}

function TabButton({ id, label, now, pick }: { readonly id: Tab; readonly label: string; readonly now: Tab; readonly pick: (tab: Tab) => void }) {
  return (
    <button aria-selected={id === now} className={cn("rounded-full px-3.25 py-1.5 text-[13px]", id === now ? "bg-primary font-semibold text-white" : "text-ink-dim hover:text-foreground")} onClick={() => pick(id)} role="tab" type="button">
      {label}
    </button>
  );
}

function Diff({ file }: { readonly file: ChangedFile }) {
  const hunks = file.patch ? parsePatch(file.patch) : [];
  if (hunks.length === 0) {
    return (
      <div className="flex-none rounded-[18px] border px-3.5 py-3 text-[13px] text-muted-foreground">
        <span className="font-mono font-semibold text-[12.5px] text-foreground">{file.path}</span> is binary or too large to show here.
      </div>
    );
  }
  return (
    <div className="flex-none overflow-hidden rounded-[18px] border">
      {hunks.map((h, i) => (
        <div key={h.header}>
          <div className="flex justify-between gap-3 bg-panel px-3.5 py-2.25 font-mono text-[12.5px]">
            <span className="min-w-0 truncate font-semibold">{i === 0 ? file.path : ""}</span>
            <span className="flex-none text-muted-foreground">{h.header}</span>
          </div>
          <PatchTable rows={h.rows} />
        </div>
      ))}
    </div>
  );
}
