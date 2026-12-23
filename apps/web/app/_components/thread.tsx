"use client";

import type { Activity } from "eve/events";
import type { EveMessage, EveMessagePart, EveToolPart, Interaction } from "eve/react";
import type { ReactNode } from "react";
import { MessageResponse } from "@/components/ai-elements/message";
import { HatAvatar, type HatName } from "@/components/clara/hat";
import { LiveDot } from "@/components/clara/ui";
import { callLine, parseComment, toolParts } from "@/lib/activity";
import { surfaceFor, type View } from "@/lib/work-types";
import { cn } from "@/lib/utils";
import { ApprovalCard, CommentCard, FileCard, HatsCard, runRow, type Size } from "./cards";
import { AttachmentPart, QuestionRequest, SignInPrompt } from "./questions";
import { agentName, type TaskSession, useTask } from "./session";

/** Something an agent says: its face, then serif prose. */
export function Say({ hat, size, text, streaming = false }: { readonly hat: HatName; readonly size: Size; readonly text: string; readonly streaming?: boolean }) {
  return (
    <div className={cn("flex", size === "wide" ? "gap-3.5" : "gap-2.5")}>
      <HatAvatar hat={hat} size={size === "wide" ? 34 : 28} />
      <MessageResponse caret="block" className={cn("clara-prose min-w-0 flex-1", size === "wide" ? "text-[18px] leading-[1.6]" : "text-[16.5px] leading-[1.55]")} isAnimating={streaming}>
        {text}
      </MessageResponse>
    </div>
  );
}

export function Bubble({ size, pending = false, children }: { readonly size: Size; readonly pending?: boolean; readonly children: ReactNode }) {
  return (
    <div
      className={cn(
        "whitespace-pre-wrap break-words",
        size === "wide" ? "max-w-[calc(90%+38px)] self-start rounded-[20px] bg-linen px-4.5 py-3.5 text-[15px] leading-[1.55]" : "flex-none rounded-[18px] bg-bubble px-3.5 py-3 text-[14px] leading-[1.5]",
        pending && "opacity-70",
      )}
    >
      {children}
    </div>
  );
}

const textOf = (message: EveMessage) => message.parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n\n");

/** The conversation with Clara. Steps she takes show in the side panel; here are words, cards and requests. */
export function Thread({ size, hat = "clara", after, skip, messages: part }: { readonly size: Size; readonly hat?: HatName; /** Cards about the work beside it. */ readonly after?: ReactNode; /** Approvals a view shows in its own way. */ readonly skip?: (ask: Interaction) => boolean; /** Part of the conversation, when a view shows only that. */ readonly messages?: readonly EveMessage[] }) {
  const task = useTask();
  const shownFiles = new Set<string>();
  const items: ReactNode[] = [];
  const messages = part ?? task.messages;
  for (let i = 0; i < messages.length; i++) {
    const message = messages[i] as EveMessage;
    if (message.role === "user") {
      const files = message.parts.filter((p) => p.type === "file");
      const words = textOf(message);
      const comment = parseComment(words);
      if (comment) {
        const answers: EveMessage[] = [];
        for (let j = i + 1; messages[j]?.role === "assistant"; j++) answers.push(messages[j] as EveMessage);
        items.push(<CommentCard {...comment} hat={hat} key={message.id} reply={answers.map(textOf).filter(Boolean).join("\n\n")} />);
        // The answer sits in the card; anything else those turns made still shows below it.
        for (const a of answers) items.push(<Parts key={a.id} message={a} hat={hat} shownFiles={shownFiles} size={size} skipText />);
        i += answers.length;
        continue;
      }
      if (words || files.length > 0) {
        items.push(
          <Bubble key={message.id} pending={message.metadata?.optimistic} size={size}>
            {words}
            {files.length > 0 ? (
              <span className={cn("flex flex-wrap gap-2", words && "mt-2.5")}>
                {files.map((p, n) => (
                  <AttachmentPart key={`${p.filename}-${n}`} part={p} />
                ))}
              </span>
            ) : null}
          </Bubble>,
        );
      }
      continue;
    }
    items.push(<Parts hat={hat} key={message.id} message={message} shownFiles={shownFiles} size={size} />);
  }

  const cardFiles = messages.flatMap((m) => m.parts.flatMap((p) => (p.type === "tool" && p.name === "publish_artifact" ? [fileId(p)] : [])));
  const loose = size === "wide" ? task.work.files.filter((f) => !cardFiles.includes(f.id)) : [];
  const approvals = task.asks.filter((a) => a.request.kind === "approval" && !skip?.(a));
  return (
    <>
      {items}
      {loose.length > 0 && !task.busy ? loose.map((f) => <FileCard file={f} key={f.id} size={size} />) : null}
      {after}
      {approvals.map((ask) => (
        <ApprovalCard ask={ask} key={ask.interactionId} size={size} />
      ))}
      <Working size={size} />
      {task.error ? (
        <div className="flex-none rounded-[20px] bg-rose px-4 py-3 text-[13.5px] text-rose-ink leading-[1.45]" role="alert">
          {task.error}
        </div>
      ) : null}
    </>
  );
}

const fileId = (part: EveToolPart): string | undefined => {
  const output = part.output as { artifactId?: unknown } | undefined;
  return typeof output?.artifactId === "string" ? output.artifactId : undefined;
};

function Parts({ message, size, hat, shownFiles, skipText = false }: { readonly message: EveMessage; readonly size: Size; readonly hat: HatName; readonly shownFiles: Set<string>; readonly skipText?: boolean }) {
  const task = useTask();
  const lastDrawing = task.messages.flatMap((m) => m.parts.filter((p) => p.type === "tool" && p.name === "canvas" && (p.input as { action?: unknown } | undefined)?.action === "draw")).at(-1);
  return message.parts.map((part, index) => {
    const key = part.type === "tool" ? part.callId : `${part.type}-${index}`;
    switch (part.type) {
      case "text":
        return part.text.trim() && !skipText ? <Say hat={hat} key={key} size={size} streaming={part.state === "streaming"} text={part.text} /> : null;
      case "interaction":
        if (part.request.signIn) return <SignInPrompt key={key} part={part} />;
        return part.request.kind === "question" ? <QuestionRequest answer={part.answer} canRespond={task.canRespond(part.interactionId)} interaction={part} key={key} onAnswers={task.answer} /> : null;
      case "tool": {
        if (part.name === "delegate" || part.name === "wide_run") return <Delegation key={key} part={part} size={size} />;
        if (part.name === "publish_artifact") {
          const id = fileId(part);
          // The card shows the file as it is now, so an earlier version isn't offered twice.
          const file = task.work.files.find((f) => f.id === id);
          if (!file || shownFiles.has(file.id) || size === "narrow") return null;
          shownFiles.add(file.id);
          return <FileCard file={file} key={key} size={size} />;
        }
        if (part === lastDrawing) return <PlaceLink key={key} link={{ view: "design", label: "Drew it on the canvas · open it" }} size={size} />;
        return <Questions key={key} part={part} />;
      }
      default:
        return null;
    }
  });
}

function Questions({ part }: { readonly part: EveToolPart }) {
  const task = useTask();
  return task.questionsFor(part.callId).map((question) => {
    // The call's part shows an answer this client sent at once; the view, once eve has it.
    const { answer, ...request } = part.interaction?.interactionId === question.interactionId ? part.interaction : question;
    return <QuestionRequest answer={answer} canRespond={task.canRespond(request.interactionId)} interaction={request} key={request.interactionId} onAnswers={task.answer} />;
  });
}

const MAX_DELEGATIONS = 20;

/** One batch of agents, and where to see what they did. */
function Delegation({ part, size }: { readonly part: EveToolPart; readonly size: Size }) {
  const task = useTask();
  const runs = task.work.runs.filter((r) => r.callId === part.callId);
  // The run view draws the batch itself, and the computer view shows its steps.
  if (runs.length === 0 || task.view === "run" || task.view === "computer") return null;
  const wide = new Set(toolParts(task.messages).flatMap((p) => (p.name === "wide_run" ? [p.callId] : [])));
  const upTo = task.work.runs.filter((r) => !wide.has(r.callId)).findLastIndex((r) => r.callId === part.callId) + 1;
  // A wide run has its own allowance, so it isn't counted against the delegations.
  const count = part.name === "wide_run" ? `${runs.length} agents, one per item` : `${upTo} of ${MAX_DELEGATIONS} delegations`;
  const rows = runs.map((r) => runRow(r, size));
  const verified = runs.filter((r) => r.verified !== null);
  if (verified.length > 0) {
    const all = verified.every((r) => r.verified);
    rows.push({ key: "clara", hat: "clara", title: "Clara", detail: all ? "Checked the results against the request" : "Checked the results and found gaps", state: all ? "done" : "failed" });
  }
  return (
    <>
      <HatsCard label={size === "wide" ? `Clara changed hats · ${count}` : "Clara changed hats"} rows={rows} size={size} />
      <PlaceLink link={placeOf(task, runs)} size={size} />
    </>
  );
}

/** Opens the view where the work is, unless it is already open. */
function PlaceLink({ link, size }: { readonly link: Place; readonly size: Size }) {
  const task = useTask();
  if (task.view === link.view) return null;
  return (
    <div className={size === "wide" ? "-mt-2.5 pl-12" : "pl-9.5"}>
      <button
        className={cn("text-left text-muted-foreground underline hover:text-foreground", size === "wide" ? "text-[13px] decoration-line-strong underline-offset-3" : "text-[12.5px]")}
        onClick={() => task.show(link.view, link.file)}
        type="button"
      >
        {link.label}
      </button>
    </div>
  );
}

interface Place {
  readonly view: View;
  readonly file?: string;
  readonly label: string;
}

function placeOf(task: TaskSession, runs: TaskSession["work"]["runs"]): Place {
  if (runs.length > 2) return { view: "run", label: `${runs.length} agents worked together · see the run` };
  const file = task.work.files[0];
  for (const run of [...runs].reverse()) {
    if (run.target === "developer") return { view: "code", label: `Handed to ${agentName(run.hat)} · view the work` };
    if (run.target === "operator") return { view: "computer", label: "Used her computer · watch it" };
    if (run.target === "document-analyst" && file) return { view: surfaceFor(file.format), file: file.id, label: `Handed to ${agentName(run.hat)} · view the work` };
  }
  return { view: "run", label: "See the run" };
}

/** What is happening right now, until there is something to read. */
function Working({ size }: { readonly size: Size }) {
  const task = useTask();
  const last = task.messages.at(-1);
  const answering = last?.role === "assistant" && last.parts.at(-1)?.type === "text";
  if (task.resuming && task.messages.length === 0) return <p className="text-[13px] text-muted-foreground">Opening the conversation…</p>;
  // The run view shows what every agent is doing.
  if (task.view === "run" && task.work.runs.some((r) => r.status === "running")) return null;
  if (!task.busy || answering || task.asks.length > 0) return null;
  return (
    <p aria-live="polite" className={cn("flex-none truncate text-[13px] text-muted-foreground", size === "wide" ? "pl-12" : "pl-9.5")}>
      <LiveDot />
      {doing(last?.parts ?? [], task.now)}
    </p>
  );
}

function doing(parts: readonly EveMessagePart[], now: Activity | undefined): string {
  const tool = parts.findLast((p): p is EveToolPart => p.type === "tool");
  const line = tool ? callLine(tool) : null;
  if ((tool?.name === "delegate" || tool?.name === "wide_run") && line?.state === "working") return "Agents are working";
  if (line?.state === "working") return `${line.verb} ${line.target}`.trim();
  if (now?.kind === "compacting") return "Tidying up the conversation";
  return "Thinking";
}
