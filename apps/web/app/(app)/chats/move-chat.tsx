"use client";

import { useTransition } from "react";
import { moveChatAction } from "@/app/(app)/projects/actions";

/** Moves a chat into one of the person's projects, or out of any. */
export function MoveChat({
  sessionId,
  projectId,
  projects,
}: {
  readonly sessionId: string;
  readonly projectId: string | null;
  readonly projects: readonly { id: string; name: string }[];
}) {
  const [pending, startTransition] = useTransition();
  return (
    <select
      aria-label="Project"
      className="max-w-40 shrink-0 rounded-full border border-line-pill bg-card px-3 py-1.5 text-muted-foreground text-xs"
      defaultValue={projectId ?? ""}
      disabled={pending}
      onChange={(e) => {
        const next = e.currentTarget.value || null;
        startTransition(async () => {
          await moveChatAction(sessionId, next);
        });
      }}
    >
      <option value="">No project</option>
      {projects.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  );
}
