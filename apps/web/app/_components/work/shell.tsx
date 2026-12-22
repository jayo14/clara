"use client";

import type { ComponentProps, ReactNode, RefObject } from "react";
import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Card, Chip } from "@/components/clara/ui";
import type { Shared } from "@/lib/use-work";
import { SURFACE_LABELS, SURFACES, type Surface, surfaceFor, type View } from "@/lib/work-types";
import { cn } from "@/lib/utils";
import { Composer, type ComposerHandle, type Mention } from "../composer";
import { type Standing, useTask } from "../session";
import { HAT_MENTIONS } from "../task-view";
import { Bubble } from "../thread";

/* The frame every work view shares: the chat on the left, the work in a card on the right. */

export const actionClass = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3.75 py-2 font-semibold text-[13px] disabled:opacity-60";

export function Action({ primary = false, className, ...props }: ComponentProps<"button"> & { readonly primary?: boolean }) {
  return <button className={cn(actionClass, primary ? "border-primary bg-primary text-white hover:bg-primary/90" : "border-line-pill bg-card hover:border-primary", className)} type="button" {...props} />;
}

export function ActionLink({ primary = false, className, ...props }: ComponentProps<"a"> & { readonly primary?: boolean }) {
  return <a className={cn(actionClass, primary ? "border-primary bg-primary text-white hover:bg-primary/90" : "border-line-pill bg-card hover:border-primary", className)} {...props} />;
}

export function ChatColumn({
  standing,
  placeholder,
  onSend,
  mentions = HAT_MENTIONS,
  handle,
  children,
}: {
  readonly standing: Standing;
  readonly placeholder: string;
  /** Replaces sending to Clara, such as to reach an agent directly. */
  readonly onSend?: (text: string) => Promise<void>;
  readonly mentions?: readonly Mention[];
  readonly handle?: RefObject<ComposerHandle | null>;
  readonly children: ReactNode;
}) {
  const task = useTask();
  return (
    <section className="flex min-h-0 min-w-0 flex-col border-r max-lg:flex-1 max-lg:border-r-0 max-lg:group-not-data-chat/work:hidden lg:w-100 lg:flex-none">
      <header className="flex flex-none items-center gap-2.5 px-5.5 py-4">
        <h1 className="min-w-0 flex-1 truncate font-semibold text-[14px]">
          <button className="max-w-full truncate hover:underline hover:underline-offset-3" onClick={() => task.show("task")} title="Back to the whole conversation" type="button">
            {task.title}
          </button>
        </h1>
        <Chip tone={standing.tone}>{standing.label}</Chip>
      </header>
      <Conversation className="min-h-0" resize="instant">
        <ConversationContent className="gap-3.5 px-5.5 pt-1.5 pb-3">
          {children}
          {task.notes.map((n, i) => (
            <Bubble key={`${i}-${n}`} size="narrow">
              {n}
            </Bubble>
          ))}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      <div className="flex-none px-5.5 pb-5.5">
        <Composer
          disabled={task.resuming}
          handle={handle}
          mentions={mentions}
          onSend={(m) => (onSend && m.files.length === 0 ? onSend(m.text) : task.send(m.text, m.files))}
          onStop={task.open ? task.stop : undefined}
          placeholder={placeholder}
          size="narrow"
        />
      </div>
    </section>
  );
}

export function WorkCard({ header, children }: { readonly header: ReactNode; readonly children: ReactNode }) {
  return (
    <main className="flex min-h-0 min-w-0 flex-1 p-3 max-lg:group-data-chat/work:hidden lg:px-4 lg:pt-3.5 lg:pb-4">
      <Card className="relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-[28px]">
        <div className="flex min-h-14.75 flex-none flex-wrap items-center gap-2 border-line-soft border-b px-3.5 py-3">{header}</div>
        <div className="relative flex min-h-0 flex-1 flex-col">{children}</div>
      </Card>
    </main>
  );
}

/** What happened to the link, and the way to turn it off again. */
export function ShareNotice({ shared, onChange }: { readonly shared: Shared; readonly onChange: (next: Shared) => void }) {
  const { text, turnOff } = shared;
  return (
    <>
      <span className="break-all">{text}</span>
      {turnOff ? (
        <button
          className="flex-none font-semibold underline underline-offset-3"
          onClick={async () => {
            const next = await turnOff();
            onChange(next.startsWith("Sharing is off") ? { text: next } : { text: next, turnOff });
          }}
          type="button"
        >
          Turn off
        </button>
      ) : null}
    </>
  );
}

/** The six work views, and what can be done with the one that is open. */
export function SurfaceHeader({ surface, children }: { readonly surface: Surface; readonly children?: ReactNode }) {
  const { show, work } = useTask();
  return (
    <>
      <nav aria-label="Work" className="flex max-w-full gap-0.5 overflow-x-auto rounded-full bg-panel p-0.75">
        {SURFACES.map((s) => (
          <button
            aria-current={s === surface ? "page" : undefined}
            className={cn("rounded-full px-3.25 py-1.75 font-medium text-[13px]", s === surface ? "bg-primary text-white" : "text-ink-dim hover:text-foreground")}
            key={s}
            onClick={() => show(s, work.files.find((f) => surfaceFor(f.format) === s)?.id)}
            type="button"
          >
            {SURFACE_LABELS[s]}
          </button>
        ))}
      </nav>
      <div className="ml-auto flex gap-2">{children}</div>
    </>
  );
}

/** What a view says before there is anything in it. */
export function Empty({ title, children, ideas = [] }: { readonly title: string; readonly children: ReactNode; readonly ideas?: readonly { label: string; view: View }[] }) {
  const { show } = useTask();
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
      <span className="font-serif text-[24px]">{title}</span>
      <p className="max-w-100 text-[14px] text-muted-foreground leading-[1.5]">{children}</p>
      {ideas.map((i) => (
        <Action className="mt-2" key={i.view} onClick={() => show(i.view)}>
          {i.label}
        </Action>
      ))}
    </div>
  );
}
