"use client";

import { type FormEvent, useState } from "react";
import { Field, FormError, SubmitButton } from "@/components/clara/auth";
import { authClient } from "@/lib/auth-client";

export function ForgotForm({ canSend }: { readonly canSend: boolean }) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string>();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();
    if (!canSend) return setError("This copy of Clara can't send email yet, so it can't reset passwords. Ask whoever runs it to set up email.");
    setState("sending");
    setError(undefined);
    const { error: failed } = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
    setState(failed ? "idle" : "sent");
    if (failed) setError(failed.message ?? "The link couldn't be sent. Try again.");
  }

  return (
    <form className="flex flex-col gap-4.5" onSubmit={onSubmit}>
      <Field autoComplete="email" autoFocus id="email" label="Email" placeholder="you@example.com" required type="email" />
      <SubmitButton pending={state === "sending"}>{state === "sent" ? "Send it again" : "Send reset link"}</SubmitButton>
      <FormError>{error}</FormError>
      <p aria-live="polite" className="rounded-[16px] bg-sage px-4 py-3.25 text-[#2F4A38] text-[13px] leading-[1.45]">
        {state === "sent" ? "If that email has an account, the link is on its way. " : ""}
        The link works for 30 minutes. If the email doesn't arrive, check spam or try again.
      </p>
    </form>
  );
}
