"use client";

import Link from "next/link";
import { type ComponentProps, type ReactNode, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

/* Pieces the sign-in screens share. Sizes follow the design: borders sit outside the 48px fields. */

export const linkClass = "font-semibold text-primary underline";

const focusRing = "focus:border-2 focus:border-primary focus:shadow-[0_0_0_4px_rgba(31,77,54,.12)]";
export const fieldClass = cn("h-12 rounded-[14px] border border-input bg-card px-4 text-[15px] text-black outline-none focus:h-11.5 focus:px-3.75", focusRing);

export function AuthScreen({
  corner,
  back,
  badge,
  title,
  lead,
  children,
}: {
  /** "New to Clara? Create an account", top right. */
  readonly corner?: { readonly text: string; readonly link: string; readonly href: string };
  readonly back?: { readonly text: string; readonly href: string };
  readonly badge?: ReactNode;
  readonly title: string;
  readonly lead: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <>
      <div className="flex min-h-6 justify-end text-[14px] text-ink-dim">
        {corner ? (
          <span>
            {corner.text}{" "}
            <Link className={linkClass} href={corner.href}>
              {corner.link}
            </Link>
          </span>
        ) : null}
      </div>
      <div className="flex flex-1 items-center justify-center py-8 lg:py-0">
        <div className="flex w-98 max-w-full flex-col gap-4.5">
          {back ? (
            <Link className="inline-flex gap-1.5 text-[14px] text-ink-dim" href={back.href}>
              ← {back.text}
            </Link>
          ) : null}
          {badge}
          <div className="mb-1.5 flex flex-col gap-2">
            <h1 className="font-normal font-serif text-[38px] leading-[1.1]">{title}</h1>
            <p className="text-[15px] text-muted-foreground leading-[1.5]">{lead}</p>
          </div>
          {children}
        </div>
      </div>
    </>
  );
}

export function Field({ label, aside, className, ...props }: ComponentProps<"input"> & { readonly id: string; readonly label: string; readonly aside?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <label className="font-semibold text-[13px]" htmlFor={props.id}>
          {label}
        </label>
        {aside}
      </div>
      <input className={cn(fieldClass, "box-content min-w-0", className)} name={props.id} style={{ width: "auto" }} {...props} />
    </div>
  );
}

export function SubmitButton({ pending, children }: { readonly pending: boolean; readonly children: ReactNode }) {
  return (
    <button className="flex h-12.5 items-center justify-center rounded-full bg-primary font-semibold text-[15px] text-white hover:bg-primary/90 disabled:opacity-60" disabled={pending} type="submit">
      {children}
    </button>
  );
}

export function FormError({ children }: { readonly children?: ReactNode }) {
  return children ? (
    <p className="rounded-[16px] bg-rose px-4 py-3.25 text-[13px] text-rose-ink leading-[1.45]" role="alert">
      {children}
    </p>
  ) : null;
}

/** Google and GitHub. One that isn't set up here says so instead of failing after a redirect. */
export function SocialButtons({ google, github }: { readonly google: boolean; readonly github: boolean }) {
  const [message, setMessage] = useState<string>();
  const start = async (provider: "google" | "github", name: string, ready: boolean) => {
    if (!ready) return setMessage(`Signing in with ${name} isn't set up on this copy of Clara yet. Use your email instead.`);
    setMessage(undefined);
    const { error } = await authClient.signIn.social({ provider, callbackURL: "/", errorCallbackURL: "/sign-in" });
    if (error) setMessage(error.message ?? `${name} didn't answer. Try again.`);
  };
  const tile = "inline-flex size-6 items-center justify-center rounded-[8px] bg-hat-document font-bold text-[11px]";
  const pill = "box-border flex h-12.5 flex-1 items-center justify-center gap-2.25 rounded-full border border-input bg-card font-semibold text-[14px] hover:border-primary";
  return (
    <>
      <div className="my-0.5 flex items-center gap-3 text-[12.5px] text-faint">
        <span className="h-px flex-1 bg-border" />
        or
        <span className="h-px flex-1 bg-border" />
      </div>
      <div className="flex gap-2.5">
        <button className={pill} onClick={() => void start("google", "Google", google)} type="button">
          <span className={tile}>G</span>Google
        </button>
        <button className={pill} onClick={() => void start("github", "GitHub", github)} type="button">
          <span className={tile}>GH</span>GitHub
        </button>
      </div>
      <FormError>{message}</FormError>
    </>
  );
}
