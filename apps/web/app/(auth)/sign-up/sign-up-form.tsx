"use client";

import { checkPassword, passwordHint } from "@shared/password";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { Field, FormError, linkClass, SocialButtons, SubmitButton } from "@/components/clara/auth";
import { Icon } from "@/components/clara/icons";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { toVerifyEmail } from "@/lib/verify-email";

export function SignUpForm({ methods }: { readonly methods: { github: boolean; google: boolean; email: boolean } }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const check = checkPassword(password);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!check.ok) return setError(passwordHint(password));
    const email = String(form.get("email") ?? "").trim();
    setPending(true);
    setError(undefined);
    const { error: failed } = await authClient.signUp.email({ email, password, name: String(form.get("name") ?? "").trim() });
    if (failed) {
      setPending(false);
      return setError(failed.message ?? "That didn't work. Check your details and try again.");
    }
    if (methods.email) toVerifyEmail(email);
    else window.location.assign("/");
  }

  return (
    <>
      <form className="flex flex-col gap-4.5" onSubmit={onSubmit}>
        <Field autoComplete="name" id="name" label="Your name" maxLength={80} placeholder="Full name" required />
        <Field autoComplete="email" id="email" label="Email" placeholder="you@example.com" required type="email" />
        <Field
          aria-describedby="password-hint"
          autoComplete="new-password"
          id="password"
          label="Password"
          onChange={(e) => setPassword(e.currentTarget.value)}
          placeholder="At least 8 characters"
          required
          type="password"
          value={password}
        />
        <div className="-mt-2 flex flex-col gap-1.5">
          <div aria-hidden="true" className="flex gap-1.25">
            {[1, 2, 3, 4].map((bar) => (
              <span className={cn("h-1.25 flex-1 rounded-full", password && check.strength >= bar ? "bg-primary" : "bg-line-pill")} key={bar} />
            ))}
          </div>
          <span aria-live="polite" className="text-[12px] text-muted-foreground" id="password-hint">
            {password ? passwordHint(password) : "At least 8 characters, with a number."}
          </span>
        </div>
        <label className="flex items-start gap-2.5 text-[13px] text-ink-mid leading-[1.45]">
          <span className="relative mt-px inline-flex size-5 flex-none">
            <input className="peer size-5 cursor-pointer appearance-none rounded-[7px] border border-line-strong bg-card checked:border-primary checked:bg-primary" name="terms" required type="checkbox" />
            <Icon className="pointer-events-none absolute top-1 left-1 text-white opacity-0 peer-checked:opacity-100" name="check" size={12} weight={3} />
          </span>
          <span>
            I agree to the{" "}
            <Link className={linkClass} href="/terms" target="_blank">
              Terms
            </Link>{" "}
            and{" "}
            <Link className={linkClass} href="/privacy" target="_blank">
              Privacy Policy
            </Link>
            .
          </span>
        </label>
        <FormError>{error}</FormError>
        <SubmitButton pending={pending}>Create account</SubmitButton>
      </form>
      <SocialButtons {...methods} />
    </>
  );
}
