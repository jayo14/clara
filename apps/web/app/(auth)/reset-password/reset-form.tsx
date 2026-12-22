"use client";

import { checkPassword, passwordHint } from "@shared/password";
import { type FormEvent, useState } from "react";
import { Dot } from "@/components/clara/ui";
import { Field, FormError, SubmitButton } from "@/components/clara/auth";
import { authClient } from "@/lib/auth-client";

export function ResetForm({ token }: { readonly token: string }) {
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const check = checkPassword(password);
  const match = password.length > 0 && password === repeat;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!check.ok) return setError(passwordHint(password));
    if (!match) return setError("The passwords don't match.");
    setPending(true);
    setError(undefined);
    const { error: failed } = await authClient.resetPassword({ newPassword: password, token });
    if (failed) {
      setPending(false);
      return setError(failed.code === "INVALID_TOKEN" ? "That link has expired. Ask for a new one." : (failed.message ?? "The password didn't change. Try again."));
    }
    window.location.assign("/sign-in");
  }

  return (
    <form className="flex flex-col gap-4.5" onSubmit={onSubmit}>
      <Field autoComplete="new-password" autoFocus id="password" label="New password" onChange={(e) => setPassword(e.currentTarget.value)} placeholder="New password" required type="password" value={password} />
      <Field autoComplete="new-password" id="repeat" label="Confirm password" onChange={(e) => setRepeat(e.currentTarget.value)} placeholder="Repeat it" required type="password" value={repeat} />
      <ul className="flex flex-col gap-1.75 rounded-[16px] bg-panel px-4 py-3.25">
        <Rule met={check.long}>At least 8 characters</Rule>
        <Rule met={check.number}>A number</Rule>
        <Rule met={match}>Passwords match</Rule>
        <Rule met={check.symbol}>A symbol (optional, makes it stronger)</Rule>
      </ul>
      <FormError>{error}</FormError>
      <SubmitButton pending={pending}>Reset password</SubmitButton>
    </form>
  );
}

function Rule({ met, children }: { readonly met: boolean; readonly children: string }) {
  return (
    <li className={`flex gap-2.25 text-[13px] ${met ? "text-prose" : "text-muted-foreground"}`}>
      {met ? <b className="text-primary">✓</b> : <Dot className="mx-px text-fainter" hollow />}
      {children}
      <span className="sr-only">{met ? " (met)" : " (not met)"}</span>
    </li>
  );
}
