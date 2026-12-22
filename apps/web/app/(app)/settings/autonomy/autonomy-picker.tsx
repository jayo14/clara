"use client";

import { useState, useTransition } from "react";
import { AUTONOMY_DESCRIPTIONS, AUTONOMY_LEVELS, type AutonomyLevel } from "@shared/autonomy";
import { setAutonomyAction } from "./actions";

export function AutonomyPicker({ current }: { readonly current: AutonomyLevel }) {
  const [level, setLevel] = useState<AutonomyLevel>(current);
  const [notice, setNotice] = useState<{ ok: boolean; message: string }>();
  const [pending, startTransition] = useTransition();
  return (
    <fieldset className="space-y-3" disabled={pending}>
      <legend className="sr-only">Autonomy level</legend>
      {AUTONOMY_LEVELS.map((id) => (
        <label
          className="flex cursor-pointer gap-3 rounded-[22px] border bg-card p-5 has-[:checked]:border-primary has-[:checked]:shadow-[0_0_0_1px_#1F4D36]"
          key={id}
        >
          <input
            checked={level === id}
            className="mt-1 accent-primary"
            name="autonomy"
            onChange={() => {
              setLevel(id);
              startTransition(async () => setNotice(await setAutonomyAction(id)));
            }}
            type="radio"
            value={id}
          />
          <span className="space-y-1">
            <span className="block font-medium">{AUTONOMY_DESCRIPTIONS[id].label}</span>
            <span className="block text-muted-foreground text-sm">{AUTONOMY_DESCRIPTIONS[id].detail}</span>
          </span>
        </label>
      ))}
      {notice ? (
        <p className={notice.ok ? "text-sm" : "text-destructive text-sm"} role="status">
          {notice.message}
        </p>
      ) : null}
    </fieldset>
  );
}
