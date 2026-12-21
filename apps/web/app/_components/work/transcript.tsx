"use client";

import type { EveMessage } from "eve/react";
import type { HatName } from "@/components/clara/hat";
import { type CallLine, callLine } from "@/lib/activity";
import { cn } from "@/lib/utils";
import { Bubble, Say } from "../thread";

/** One tool call: what it was, what it touched and how it came out. */
export function ToolCard({ call }: { readonly call: CallLine }) {
  return (
    <div className="flex-none overflow-hidden rounded-[14px] border bg-card">
      <div className="flex items-center gap-2 px-3 py-2 text-[12.5px]">
        <span className="rounded-[8px] bg-linen px-2 py-0.5 font-mono font-semibold text-[12.5px] text-primary">{call.verb}</span>
        <span className="min-w-0 flex-1 truncate font-mono text-[12.5px]">{call.target}</span>
        <span className={cn("text-[12px]", call.state === "failed" ? "text-rose-ink" : "text-muted-foreground")}>{call.note || (call.state === "working" ? "running" : call.state === "waiting" ? "waiting" : call.state === "failed" ? "failed" : "")}</span>
      </div>
      {call.output.length > 0 ? (
        <div className="overflow-hidden bg-terminal px-3.5 py-2.5 font-mono text-[12px] text-terminal-ink leading-[1.65]">
          {call.output.map((line, i) => (
            <div className={cn("truncate", i === call.output.length - 1 && call.state === "done" && "text-[#9FD1AE]")} key={`${i}-${line}`}>
              {line}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

const NOTE = /^The user is watching your work and sent this note\.[^\n]*\n\n/;

/** An agent's own conversation: what it said, ran, and was told on the way. */
export function Transcript({ messages, hat }: { readonly messages: readonly EveMessage[]; readonly hat: HatName }) {
  const brief = messages.findIndex((m) => m.role === "user");
  return messages.flatMap((message, m) => {
    // The brief is shown as the hand-over card.
    if (m === brief) return [];
    return message.parts.map((part, i) => {
      const key = `${message.id}-${i}`;
      if (part.type === "text" && part.text.trim()) {
        return message.role === "user" ? (
          <Bubble key={key} size="narrow">
            {part.text.replace(NOTE, "")}
          </Bubble>
        ) : (
          <Say hat={hat} key={key} size="narrow" streaming={part.state === "streaming"} text={part.text} />
        );
      }
      if (part.type !== "tool") return null;
      const call = callLine(part);
      return call ? <ToolCard call={call} key={key} /> : null;
    });
  });
}

/** What Clara and the person said after one batch of work was handed over. */
export function messagesAfterCall(messages: readonly EveMessage[], callId: string | undefined): EveMessage[] {
  const at = messages.findIndex((m) => m.parts.some((p) => p.type === "tool" && p.callId === callId));
  const holder = messages[at];
  if (!holder) return [...messages];
  const parts = holder.parts.slice(holder.parts.findIndex((p) => p.type === "tool" && p.callId === callId) + 1);
  return [{ ...holder, parts }, ...messages.slice(at + 1)];
}
