"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  addMemoryAction,
  confirmMemoryAction,
  editMemoryAction,
  forgetAllAction,
  forgetMemoryAction,
  type MemoryActionResult,
} from "./actions";

export interface MemoryRow {
  id: string;
  kind: "preference" | "fact" | "assumption";
  content: string;
  source: "user-stated" | "inferred" | "settings";
  project: string | null;
  fromChat: string | null;
  updatedAt: string;
}

const GROUPS = [
  { kind: "preference", title: "Preferences" },
  { kind: "fact", title: "Facts" },
  { kind: "assumption", title: "Assumptions Clara made" },
] as const;

const SOURCE: Record<MemoryRow["source"], string> = {
  "user-stated": "You told Clara",
  inferred: "Clara inferred",
  settings: "Added here",
};

export function MemoryManager({ rows }: { readonly rows: MemoryRow[] }) {
  const [notice, setNotice] = useState<MemoryActionResult>();
  const [editing, setEditing] = useState<string>();
  const [pending, startTransition] = useTransition();
  const run = (action: () => Promise<MemoryActionResult>, after?: () => void) =>
    startTransition(async () => {
      const r = await action();
      setNotice(r);
      if (r.ok) after?.();
    });

  function onAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    run(() => addMemoryAction(String(data.get("content") ?? ""), String(data.get("kind") ?? "fact")), () => form.reset());
  }

  function onEdit(id: string) {
    return (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const content = String(new FormData(event.currentTarget).get("content") ?? "");
      run(() => editMemoryAction(id, content), () => setEditing(undefined));
    };
  }

  return (
    <div className="space-y-6">
      {notice ? (
        <p className={notice.ok ? "text-sm" : "text-destructive text-sm"} role="status">
          {notice.message}
        </p>
      ) : null}

      <form className="flex gap-2" onSubmit={onAdd}>
        <select
          aria-label="Kind"
          className="rounded-[14px] border border-input bg-card px-3 text-sm"
          defaultValue="preference"
          name="kind"
        >
          <option value="preference">Preference</option>
          <option value="fact">Fact</option>
        </select>
        <Input maxLength={500} name="content" placeholder="Something Clara should always know" required />
        <Button disabled={pending} type="submit">
          Add
        </Button>
      </form>

      {rows.length === 0 ? (
        <p className="text-muted-foreground text-sm">Clara hasn't saved anything yet.</p>
      ) : (
        GROUPS.map((g) => {
          const items = rows.filter((r) => r.kind === g.kind);
          if (items.length === 0) return null;
          return (
            <section className="space-y-2" key={g.kind}>
              <h2 className="font-medium">{g.title}</h2>
              <ul className="divide-y divide-line-soft overflow-hidden rounded-[22px] border bg-card">
                {items.map((r) => (
                  <li className="space-y-1 px-4 py-3" key={r.id}>
                    {editing === r.id ? (
                      <form className="flex gap-2" onSubmit={onEdit(r.id)}>
                        <Input defaultValue={r.content} maxLength={500} name="content" required />
                        <Button disabled={pending} size="sm" type="submit">
                          Save
                        </Button>
                        <Button onClick={() => setEditing(undefined)} size="sm" type="button" variant="ghost">
                          Cancel
                        </Button>
                      </form>
                    ) : (
                      <p className="text-sm">{r.content}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground text-xs">
                      <span>{SOURCE[r.source]}</span>
                      {r.project ? <span>Project: {r.project}</span> : <span>Everywhere</span>}
                      {r.fromChat ? (
                        <Link className="underline underline-offset-4" href={`/s/${encodeURIComponent(r.fromChat)}`}>
                          From a chat
                        </Link>
                      ) : null}
                      <time dateTime={r.updatedAt}>{new Date(r.updatedAt).toLocaleDateString()}</time>
                      <span className="ml-auto flex gap-2">
                        {r.kind === "assumption" ? (
                          <button className="hover:text-foreground" disabled={pending} onClick={() => run(() => confirmMemoryAction(r.id))} type="button">
                            It's right
                          </button>
                        ) : null}
                        <button className="hover:text-foreground" onClick={() => setEditing(r.id)} type="button">
                          Edit
                        </button>
                        <button className="hover:text-destructive" disabled={pending} onClick={() => run(() => forgetMemoryAction(r.id))} type="button">
                          Forget
                        </button>
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}

      {rows.length > 0 ? (
        <Button
          disabled={pending}
          onClick={() => {
            if (window.confirm("Forget everything Clara remembers about you? This can't be undone.")) run(() => forgetAllAction());
          }}
          variant="outline"
        >
          Forget everything
        </Button>
      ) : null}
    </div>
  );
}
