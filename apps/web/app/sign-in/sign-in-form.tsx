"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";

export function SignInForm({ github }: { readonly github: boolean }) {
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "");
    const password = String(form.get("password") ?? "");
    setPending(true);
    setError(undefined);
    const result =
      mode === "sign-in"
        ? await authClient.signIn.email({ email, password })
        : await authClient.signUp.email({ email, password, name: String(form.get("name") ?? "") || email });
    setPending(false);
    if (result.error) {
      setError(result.error.message ?? "That didn't work. Check your details and try again.");
      return;
    }
    window.location.assign("/");
  }

  return (
    <div className="space-y-4">
      <form className="space-y-3" onSubmit={onSubmit}>
        {mode === "sign-up" ? <Input aria-label="Name" autoComplete="name" name="name" placeholder="Name" /> : null}
        <Input aria-label="Email" autoComplete="email" name="email" placeholder="Email" required type="email" />
        <Input
          aria-label="Password"
          autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
          minLength={10}
          name="password"
          placeholder="Password (10+ characters)"
          required
          type="password"
        />
        {error ? (
          <p className="text-destructive text-sm" role="alert">
            {error}
          </p>
        ) : null}
        <Button className="w-full" disabled={pending} type="submit">
          {mode === "sign-in" ? "Sign in" : "Create account"}
        </Button>
      </form>
      {github ? (
        <Button
          className="w-full"
          onClick={() => void authClient.signIn.social({ provider: "github", callbackURL: "/" })}
          type="button"
          variant="outline"
        >
          Continue with GitHub
        </Button>
      ) : null}
      <p className="text-center text-muted-foreground text-sm">
        {mode === "sign-in" ? "New to Clara? " : "Already have an account? "}
        <button
          className="underline underline-offset-4"
          onClick={() => {
            setMode(mode === "sign-in" ? "sign-up" : "sign-in");
            setError(undefined);
          }}
          type="button"
        >
          {mode === "sign-in" ? "Create an account" : "Sign in"}
        </button>
      </p>
    </div>
  );
}
