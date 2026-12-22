"use client";

import type { CallState, SessionView } from "eve/events";
import { call, callState, part } from "eve/events";
import type { EveMessage, EveMessagePart, EveToolPart } from "eve/react";
import { BotIcon, BrainIcon, TerminalIcon, WrenchIcon } from "lucide-react";
import { Fragment, type ReactNode, useState } from "react";
import { BashToolContent, ToolInput, ToolOutput } from "@/components/ai-elements/tool";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";

type Step = Extract<EveMessagePart, { type: "reasoning" | "tool" }>;

/** Everything one agent thought and ran, in order, with inputs and outputs. */
export function Steps({ messages, view }: { readonly messages: readonly EveMessage[]; readonly view?: SessionView }) {
  const steps = messages.flatMap((m) => m.parts.filter((p): p is Step => p.type === "reasoning" || (p.type === "tool" && p.kind !== "control")));
  const toolLines = (step: EveToolPart): ReactNode => {
    const nested = steps.filter((s): s is EveToolPart => s.type === "tool" && parentCallIdOf(s) === step.callId);
    return (
      <Fragment key={step.callId}>
        <ToolLine part={step} state={toolCallState(view, step)} />
        {nested.length > 0 ? (
          <div className="ml-[calc(--spacing(2)-1px)] border-l pl-4">
            <Trace>{nested.map(toolLines)}</Trace>
          </div>
        ) : null}
      </Fragment>
    );
  };
  if (steps.length === 0) return null;
  const took = view ? duration(steps, view) : undefined;
  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-[12px] text-muted-foreground">
        {steps.length} {steps.length === 1 ? "step" : "steps"}
        {took}
      </p>
      <Trace>
        {steps.map((step, index) =>
          step.type === "reasoning" ? (
            <ReasoningLine key={step.id ?? index} part={step} />
          ) : isNested(step, steps) ? null : (
            toolLines(step)
          ),
        )}
      </Trace>
    </div>
  );
}

/**
 * Whether a call shows under another call of its run: the one it was made inside, such as a
 * `workflow()` program call.
 */
function isNested(step: Step, steps: readonly Step[]): boolean {
  if (step.type !== "tool") return false;
  const parent = parentCallIdOf(step);
  return steps.some((other) => other.type === "tool" && other.callId === parent);
}

/** The call a call was made inside. Earlier eve releases report none. */
function parentCallIdOf(part: EveToolPart): string | undefined {
  const parent = "parentCallId" in part ? part.parentCallId : undefined;
  return typeof parent === "string" ? parent : undefined;
}

function toolCallState(view: SessionView | undefined, part: EveToolPart): CallState | undefined {
  return (view ? callState(view, part.callId) : undefined) ?? (part.state === "streaming" ? undefined : part.state);
}

/** " for 12s": from the first step's start to the last one's end, when facts report times. */
function duration(steps: readonly Step[], view: SessionView): string | undefined {
  const times = steps.flatMap((step) => {
    const observed = step.type === "tool" ? call(view, step.callId) : part(view, step.id ?? "");
    if (observed?.startedAt === undefined) return [];
    return [Date.parse(observed.startedAt), Date.parse(observed.endedAt ?? observed.startedAt)];
  });
  if (times.length === 0) return undefined;
  const seconds = Math.round((Math.max(...times) - Math.min(...times)) / 1000);
  if (seconds < 1) return undefined;
  return seconds < 60 ? ` for ${seconds}s` : ` for ${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

/** How a call's line reads in each state: its status, and a word on why. */
const CALL_LINES: Record<
  CallState,
  { readonly status?: "running" | "error" | "pending"; readonly note?: string }
> = {
  approval: { note: "Needs approval", status: "pending" },
  blocked: { note: "Waiting for you", status: "running" },
  cancelled: { note: "Stopped" },
  completed: {},
  failed: { note: "Failed", status: "error" },
  rejected: { note: "Denied" },
  requested: { status: "pending" },
  running: { status: "running" },
};

function ToolLine({
  part,
  state,
}: {
  readonly part: EveToolPart;
  readonly state: CallState | undefined;
}) {
  // A call the model is still writing has no row yet.
  const { note, status } = state === undefined ? { status: "running" as const } : CALL_LINES[state];
  // An answer waits on its approval until every approval asked with it is decided.
  const answered =
    state === "approval" && part.interaction?.answer !== undefined
      ? "Response submitted"
      : undefined;
  const Icon = part.name === "bash" ? TerminalIcon : part.kind === "agent" ? BotIcon : WrenchIcon;
  const line = (
    <TraceLine status={status}>
      <TraceIcon>
        <Icon />
      </TraceIcon>
      <TraceTitle>{part.label}</TraceTitle>
      {(answered ?? note) ? <TraceDescription>{answered ?? note}</TraceDescription> : null}
    </TraceLine>
  );
  if (part.input === undefined && part.output === undefined && part.error === undefined)
    return line;

  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>{line}</TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="space-y-2 text-foreground">
        {part.name === "bash" ? (
          <BashToolContent
            errorText={part.error?.message}
            input={part.input}
            output={part.output}
          />
        ) : (
          <>
            {part.input === undefined ? null : <ToolInput input={part.input} />}
            <ToolOutput errorText={part.error?.message} output={part.output} />
          </>
        )}
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}

function ReasoningLine({ part }: { readonly part: Extract<Step, { type: "reasoning" }> }) {
  const [open, setOpen] = useState<boolean>();
  const running = part.state === "streaming";
  const line = (
    <TraceLine status={running ? "running" : undefined}>
      <TraceIcon>
        <BrainIcon />
      </TraceIcon>
      <TraceTitle>{running ? "Thinking" : "Thought"}</TraceTitle>
    </TraceLine>
  );
  if (part.text.length === 0) return line;

  return (
    <TraceCollapsible onOpenChange={setOpen} open={open ?? running}>
      <TraceCollapsibleTrigger>{line}</TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="whitespace-pre-wrap">{part.text}</TraceCollapsibleContent>
    </TraceCollapsible>
  );
}
