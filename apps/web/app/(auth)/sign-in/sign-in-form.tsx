"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { Field, FormError, SocialButtons, SubmitButton } from "@/components/clara/auth";
import { authClient } from "@/lib/auth-client";
import { toVerifyEmail } from "@/lib/verify-email";

export function SignInForm({ methods, socialFailed }: { readonly methods: { github: boolean; google: boolean }; readonly socialFailed: boolean }) {
  const [error, setError] = useState<string | undefined>(socialFailed ? "That sign-in didn't finish. Try again, or use your email." : undefined);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    setPending(true);
    setError(undefined);
    const { error: failed } = await authClient.signIn.email({ email, password: String(form.get("password") ?? "") });
    if (failed?.code === "EMAIL_NOT_VERIFIED") {
      await authClient.emailOtp.sendVerificationOtp({ email, type: "email-verification" });
      return toVerifyEmail(email);
    }
    if (failed) {
      setPending(false);
      return setError(failed.message ?? "That didn't work. Check your details and try again.");
    }
    window.location.assign("/");
  }

  return (
    <>
      <form className="flex flex-col gap-4.5" onSubmit={onSubmit}>
        <Field autoComplete="email" id="email" label="Email" placeholder="you@example.com" required type="email" />
        <Field
          aside={
            <Link className="font-semibold text-[13px] text-primary" href="/forgot-password">
              Forgot password?
            </Link>
          }
          autoComplete="current-password"
          id="password"
          label="Password"
          placeholder="Your password"
          required
          type="password"
        />
        <FormError>{error}</FormError>
        <SubmitButton pending={pending}>Log in</SubmitButton>
      </form>
      <SocialButtons {...methods} />
    </>
  );
}
