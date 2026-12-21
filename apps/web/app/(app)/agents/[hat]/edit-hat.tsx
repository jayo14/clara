"use client";

import { type FormEvent, useRef, useState, useTransition } from "react";
import { outlineClass, PillButton, primaryClass } from "@/components/clara/ui";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { saveHatAction } from "./actions";

interface Preferences {
  readonly instructions: string;
  readonly toolCalls: number | null;
  readonly minutes: number | null;
}

/** What a person can change about a hat: standing instructions, and lower ceilings. */
export function EditHat({
  hat,
  initial,
  ceilings,
}: {
  readonly hat: string;
  readonly initial: Preferences;
  readonly ceilings: { readonly toolCalls: number; readonly minutes: number; readonly instructions: number };
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [notice, setNotice] = useState<{ ok: boolean; message: string }>();
  const [pending, startTransition] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const number = (name: string) => (form.get(name) ? Number(form.get(name)) : null);
    startTransition(async () => {
      const result = await saveHatAction(hat, { instructions: String(form.get("instructions") ?? ""), toolCalls: number("toolCalls"), minutes: number("minutes") });
      setNotice(result);
      if (result.ok) dialog.current?.close();
    });
  }

  return (
    <>
      <PillButton className="px-5 py-3" onClick={() => dialog.current?.showModal()}>
        Edit the hat
      </PillButton>
      {notice?.ok ? (
        <span className="self-center text-[13px] text-muted-foreground" role="status">
          {notice.message}
        </span>
      ) : null}
      <dialog aria-labelledby="edit-hat" className="m-auto w-130 max-w-[calc(100vw-32px)] rounded-[28px] border bg-card p-6 text-foreground backdrop:bg-[rgba(20,36,27,.45)]" ref={dialog}>
        <form className="flex flex-col gap-4.5" onSubmit={onSubmit}>
          <h2 className="font-serif text-[26px]" id="edit-hat">
            Edit the hat
          </h2>
          <label className="flex flex-col gap-1.5 font-semibold text-[13px]">
            How Clara should work when she wears it
            <Textarea className="min-h-28 font-normal" defaultValue={initial.instructions} maxLength={ceilings.instructions} name="instructions" placeholder="For example: prefer primary sources, and keep findings under a page." />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5 font-semibold text-[13px]">
              Most tool calls
              <Input className="font-normal" defaultValue={initial.toolCalls ?? ""} max={ceilings.toolCalls} min={5} name="toolCalls" placeholder={String(ceilings.toolCalls)} type="number" />
            </label>
            <label className="flex flex-col gap-1.5 font-semibold text-[13px]">
              Most minutes
              <Input className="font-normal" defaultValue={initial.minutes ?? ""} max={ceilings.minutes} min={1} name="minutes" placeholder={String(ceilings.minutes)} type="number" />
            </label>
          </div>
          <p className="text-[13px] text-muted-foreground leading-[1.5]">You can lower these ceilings, not raise them. Approvals stay as they are.</p>
          {notice && !notice.ok ? (
            <p className="text-[13px] text-rose-ink" role="alert">
              {notice.message}
            </p>
          ) : null}
          <div className="flex gap-2.5">
            <button className={cn(primaryClass, "min-h-11 px-5.5")} disabled={pending} type="submit">
              Save
            </button>
            <button className={cn(outlineClass, "min-h-11 px-5")} onClick={() => dialog.current?.close()} type="button">
              Cancel
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
