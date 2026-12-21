"use client";

import { type ReactNode, type RefObject, useImperativeHandle, useRef, useState } from "react";
import { PromptInput, type PromptInputMessage, PromptInputTextarea, usePromptInputAttachments } from "@/components/ai-elements/prompt-input";
import { HatAvatar, type HatName } from "@/components/clara/hat";
import { Icon } from "@/components/clara/icons";
import { RoundSend } from "@/components/clara/ui";
import { cn } from "@/lib/utils";

export interface Mention {
  readonly name: string;
  readonly hint: string;
  readonly hat: HatName;
}

export interface ComposerHandle {
  /** Puts words in the composer, ready to edit, and focuses it. */
  fill: (text: string) => void;
}

const SIZES = {
  home: { box: "flex flex-col gap-3.5 rounded-[28px] px-4.5 pt-4.5 pb-3.5 shadow-[0_8px_30px_rgba(31,77,54,.07)]", text: "min-h-[84px] px-1.5 py-1 text-[17px] leading-[1.5]", send: 42, icon: 20 },
  wide: { box: "flex flex-wrap items-center gap-2.5 rounded-[26px] px-3.5 py-3 shadow-[0_6px_24px_rgba(31,77,54,.07)]", text: "min-h-9 flex-1 py-2.25 pl-2 text-[15px] leading-[18px]", send: 40, icon: 18 },
  narrow: { box: "flex flex-wrap items-center gap-2.5 rounded-[26px] py-2 pr-2 pl-4.5", text: "min-h-9.5 flex-1 py-2.5 text-[14.5px] leading-[18px]", send: 40, icon: 18 },
} as const;

/** Where the person writes to Clara. Files can be attached, pasted or dropped. */
export function Composer({
  size,
  placeholder,
  onSend,
  onStop,
  onTyping,
  disabled = false,
  mentions = [],
  initial,
  handle,
  rows = 1,
  children,
}: {
  readonly size: keyof typeof SIZES;
  readonly placeholder: string;
  readonly onSend: (message: PromptInputMessage) => Promise<void>;
  /** Given while there is work to stop; the button turns into Stop when nothing is typed. */
  readonly onStop?: () => void;
  readonly onTyping?: (typing: boolean) => void;
  readonly disabled?: boolean;
  readonly mentions?: readonly Mention[];
  readonly initial?: string;
  readonly handle?: RefObject<ComposerHandle | null>;
  readonly rows?: number;
  /** Controls beside the send button, on the home composer. */
  readonly children?: ReactNode;
}) {
  const style = SIZES[size];
  const field = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState(initial ?? "");
  const [picked, setPicked] = useState(0);
  const typed = mentions.length > 0 ? value.match(/(?:^|\s)@([\w ]{0,20})$/)?.[1]?.toLowerCase() : undefined;
  const options = typed === undefined ? [] : mentions.filter((m) => m.name.toLowerCase().startsWith(typed));
  const change = (next: string) => {
    setValue(next);
    setPicked(0);
    onTyping?.(next.trim().length > 0);
  };
  const choose = (mention: Mention) => {
    change(value.replace(/@[\w ]{0,20}$/, `@${mention.name} `));
    field.current?.focus();
  };
  useImperativeHandle(handle, () => ({
    fill(text) {
      change(text);
      field.current?.focus();
    },
  }));

  const textarea = (
    <PromptInputTextarea
      aria-label={size === "home" ? "Objective" : "Message"}
      className={style.text}
      disabled={disabled}
      onChange={(event) => change(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (options.length === 0) return;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          setPicked((picked + (event.key === "ArrowDown" ? 1 : options.length - 1)) % options.length);
        } else if (event.key === "Enter" || event.key === "Tab") {
          event.preventDefault();
          choose(options[picked] ?? (options[0] as Mention));
        }
      }}
      placeholder={placeholder}
      ref={field}
      rows={rows}
      value={value}
    />
  );
  const send = <SendButton canStop={onStop !== undefined} disabled={disabled} hasText={value.trim().length > 0} icon={style.icon} onStop={onStop} size={style.send} />;

  return (
    <div className="relative w-full">
      {options.length > 0 ? (
        <div className="absolute bottom-full left-3 z-20 mb-2 flex min-w-60 flex-col rounded-[18px] border bg-card p-1.5 shadow-[0_8px_30px_rgba(31,77,54,.12)]" role="listbox">
          {options.map((m, i) => (
            <button aria-selected={i === picked} className={cn("flex items-center gap-2.5 rounded-[12px] px-2.5 py-1.75 text-left text-[13px] hover:bg-linen", i === picked && "bg-linen")} key={m.name} onClick={() => choose(m)} role="option" type="button">
              <HatAvatar hat={m.hat} size={24} />
              <span className="font-semibold">{m.name}</span>
              <span className="truncate text-muted-foreground">{m.hint}</span>
            </button>
          ))}
        </div>
      ) : null}
      <PromptInput
        className={style.box}
        onSubmit={async (message) => {
          if (!message.text.trim() && message.files.length === 0) return;
          change("");
          await onSend(message);
        }}
      >
        <Attachments />
        {textarea}
        {size === "home" ? (
          <div className="flex flex-wrap items-center gap-2">
            {children}
            <span className="ml-auto">{send}</span>
          </div>
        ) : (
          send
        )}
      </PromptInput>
    </div>
  );
}

function SendButton({ hasText, canStop, disabled, onStop, size, icon }: { readonly hasText: boolean; readonly canStop: boolean; readonly disabled: boolean; readonly onStop?: () => void; readonly size: number; readonly icon: number }) {
  const { files } = usePromptInputAttachments();
  if (canStop && !hasText && files.length === 0) {
    return (
      <button aria-label="Stop" className="flex flex-none items-center justify-center rounded-full bg-primary text-white" onClick={onStop} style={{ width: size, height: size }} type="button">
        <Icon name="stop" size={icon} />
      </button>
    );
  }
  return <RoundSend aria-label="Send" disabled={disabled} icon={icon} size={size} />;
}

function Attachments() {
  const { files, remove } = usePromptInputAttachments();
  if (files.length === 0) return null;
  return (
    <ul className="flex w-full flex-wrap gap-2">
      {files.map((file) => (
        <li className="flex items-center gap-1.5 rounded-full bg-linen py-1 pr-1.5 pl-3 text-[12.5px] text-ink-soft" key={file.id}>
          <span className="max-w-48 truncate">{file.filename ?? "File"}</span>
          <button aria-label={`Remove ${file.filename ?? "file"}`} className="rounded-full p-0.5 hover:bg-accent-strong" onClick={() => remove(file.id)} type="button">
            <Icon name="close" size={14} />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The round + on the home composer. */
export function AttachButton() {
  const { pick } = usePromptInputAttachments();
  return (
    <button aria-label="Attach" className="box-content flex size-10 items-center justify-center rounded-full border border-line-pill bg-card text-ink-soft hover:border-primary" onClick={pick} type="button">
      <Icon name="plus" size={20} />
    </button>
  );
}
