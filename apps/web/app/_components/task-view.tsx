"use client";

import Link from "next/link";
import { useState } from "react";
import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Chip } from "@/components/clara/ui";
import { cn } from "@/lib/utils";
import { Composer, type Mention } from "./composer";
import { Panel } from "./panel";
import { standing, useTask } from "./session";
import { Bubble, Thread } from "./thread";

export const HAT_MENTIONS: readonly Mention[] = [
  { name: "Researcher", hint: "finds and cites sources", hat: "researcher" },
  { name: "Developer", hint: "works in your code", hat: "developer" },
  { name: "Documents", hint: "makes files and analysis", hat: "document" },
  { name: "Specialist", hint: "an expert for one job", hat: "specialist" },
];

/** The conversation, with what the current hat is doing beside it. */
export function TaskView({ needsKey }: { readonly needsKey: boolean }) {
  const task = useTask();
  const [panel, setPanel] = useState(false);
  const { label, tone } = standing(task);
  return (
    <div className="flex h-[calc(100dvh-56px)] items-stretch overflow-hidden lg:h-dvh">
      <section className={cn("flex min-w-0 flex-1 flex-col", panel && "max-xl:hidden")}>
        <header className="flex flex-none items-center gap-3 border-b px-5 py-3.5 sm:px-7">
          <h1 className="min-w-0 flex-1 truncate font-semibold text-[15px]">{task.title}</h1>
          <Chip className={cn("border", tone === "honey" ? "border-honey-line" : "border-transparent")} tone={tone}>
            {label}
          </Chip>
          <button className="rounded-full border border-line-pill bg-card px-3 py-1.25 font-semibold text-[12px] xl:hidden" onClick={() => setPanel(true)} type="button">
            Live
          </button>
        </header>
        <Conversation className="min-h-0" initial={task.resuming ? false : undefined} resize="instant" scrollRestorationKey={task.id ? `clara:scroll:${task.id}` : undefined}>
          <ConversationContent className="mx-auto w-full max-w-175 gap-6 px-5 py-8 sm:px-7">
            <Thread size="wide" />
            {task.notes.map((n, i) => (
              <Bubble key={`${i}-${n}`} size="wide">
                {n}
              </Bubble>
            ))}
            {needsKey ? (
              <p className="rounded-[20px] bg-honey px-4 py-3 text-[13.5px] text-honey-ink">
                <Link className="font-semibold underline underline-offset-3" href="/settings/keys">
                  Add an API key
                </Link>{" "}
                so Clara can run on your own account.
              </p>
            ) : null}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>
        <div className="mx-auto w-full max-w-175 flex-none px-5 pb-5.5 sm:px-7">
          <Composer disabled={task.resuming} mentions={HAT_MENTIONS} onSend={(m) => task.send(m.text, m.files)} onStop={task.open ? task.stop : undefined} placeholder="Reply to Clara" size="wide" />
        </div>
      </section>
      <aside className={cn("flex w-full flex-none flex-col gap-3 p-4 xl:w-100 xl:pl-0", !panel && "max-xl:hidden")}>
        <button className="self-start rounded-full border border-line-pill bg-card px-3 py-1.25 font-semibold text-[12px] xl:hidden" onClick={() => setPanel(false)} type="button">
          Back to the chat
        </button>
        <Panel />
      </aside>
    </div>
  );
}
