"use client";

import { type FormEvent, useRef, useState, useTransition } from "react";
import { outlineClass, PillButton, primaryClass } from "@/components/clara/ui";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { requestConnectorAction } from "./actions";

export function RequestConnector({ requested }: { readonly requested: readonly string[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [notice, setNotice] = useState<{ ok: boolean; message: string }>();
  const [pending, startTransition] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = String(new FormData(form).get("name") ?? "");
    startTransition(async () => {
      const result = await requestConnectorAction(name);
      setNotice(result);
      if (result.ok) form.reset();
    });
  }

  return (
    <>
      <PillButton className="px-4.5 py-2.75" onClick={() => dialog.current?.showModal()}>
        Request a connector
      </PillButton>
      <dialog aria-labelledby="request-connector" className="m-auto w-120 max-w-[92%] rounded-[32px] bg-card p-7 text-foreground shadow-[0_30px_80px_rgba(20,41,31,.35)] backdrop:bg-[rgba(27,31,26,.45)]" ref={dialog}>
        <form className="flex flex-col gap-4.5" onSubmit={onSubmit}>
          <h2 className="text-center font-serif text-[28px]" id="request-connector">
            Which app should Clara learn?
          </h2>
          <Input aria-label="App name" autoComplete="off" maxLength={80} name="name" placeholder="App name" required />
          {requested.length > 0 ? <p className="text-[13px] text-muted-foreground leading-[1.5]">You asked for: {requested.join(", ")}.</p> : null}
          {notice ? (
            <p className={cn("text-[13px]", notice.ok ? "text-primary" : "text-rose-ink")} role="status">
              {notice.message}
            </p>
          ) : null}
          <div className="flex justify-between gap-2.5">
            <button className={cn(outlineClass, "px-4.5 py-2.25 text-[13.5px]")} onClick={() => dialog.current?.close()} type="button">
              Close
            </button>
            <button className={cn(primaryClass, "px-4.5 py-2.25 text-[13.5px]")} disabled={pending} type="submit">
              Request it
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
