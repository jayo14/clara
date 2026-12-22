"use client";

import { maskEmail } from "@shared/password";
import Link from "next/link";
import { type ClipboardEvent, type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { AuthScreen, FormError, linkClass, SubmitButton } from "@/components/clara/auth";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { clearPendingEmail, pendingEmail } from "@/lib/verify-email";

const DIGITS = 6;
const RESEND_SECONDS = 60;

export function VerifyEmail() {
  const [email, setEmail] = useState<string>();
  const [digits, setDigits] = useState<string[]>(() => Array(DIGITS).fill(""));
  const [wait, setWait] = useState(RESEND_SECONDS);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    const saved = pendingEmail();
    if (saved) setEmail(saved);
    else window.location.replace("/sign-in");
  }, []);

  useEffect(() => {
    if (wait === 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const fill = (from: number, text: string) => {
    const typed = text.replace(/\D/g, "").slice(0, DIGITS - from);
    const next = digits.map((d, i) => (i >= from && i < from + typed.length ? (typed[i - from] as string) : d));
    setDigits(next);
    boxes.current[Math.min(DIGITS - 1, from + typed.length)]?.focus();
  };

  const onKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowLeft") boxes.current[index - 1]?.focus();
    if (event.key === "ArrowRight") boxes.current[index + 1]?.focus();
    if (event.key !== "Backspace") return;
    event.preventDefault();
    const at = digits[index] ? index : Math.max(0, index - 1);
    setDigits(digits.map((d, i) => (i === at ? "" : d)));
    boxes.current[at]?.focus();
  };

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const otp = digits.join("");
    if (!email || otp.length < DIGITS) return setError("Enter all 6 digits.");
    setPending(true);
    setError(undefined);
    const { error: failed } = await authClient.emailOtp.verifyEmail({ email, otp });
    if (failed) {
      setPending(false);
      setDigits(Array(DIGITS).fill(""));
      boxes.current[0]?.focus();
      return setError(failed.code === "OTP_EXPIRED" || failed.code === "TOO_MANY_ATTEMPTS" ? "That code no longer works. Ask for a new one." : "That code isn't right. Check the email and try again.");
    }
    clearPendingEmail();
    window.location.assign("/");
  }

  async function resend() {
    if (!email) return;
    setError(undefined);
    setWait(RESEND_SECONDS);
    const { error: failed } = await authClient.emailOtp.sendVerificationOtp({ email, type: "email-verification" });
    if (failed) setError(failed.message ?? "The code couldn't be sent. Try again in a minute.");
  }

  return (
    <AuthScreen
      back={{ text: "Back", href: "/sign-in" }}
      badge={
        <span aria-hidden="true" className="flex size-14 items-center justify-center rounded-[18px] bg-sage text-[26px]">
          ✉
        </span>
      }
      lead={
        <>
          We sent a 6-digit code to <b className="text-prose">{email ? maskEmail(email) : "your email"}</b>. It expires in 10 minutes.
        </>
      }
      title="Check your email"
    >
      <form className="flex flex-col gap-4.5" onSubmit={onSubmit}>
        <div className="flex gap-2.25">
          {digits.map((digit, i) => (
            <input
              aria-label={`Digit ${i + 1}`}
              autoComplete={i === 0 ? "one-time-code" : "off"}
              autoFocus={i === 0}
              className={cn(
                "box-content h-15 min-w-0 flex-1 rounded-[14px] border border-input bg-card text-center font-serif text-[28px] text-black outline-none",
                "focus:h-14.5 focus:border-2 focus:border-primary focus:shadow-[0_0_0_4px_rgba(31,77,54,.12)]",
              )}
              inputMode="numeric"
              // biome-ignore lint/suspicious/noArrayIndexKey: six fixed boxes
              key={i}
              onChange={(e) => fill(i, e.currentTarget.value.slice(digit ? -1 : 0))}
              onKeyDown={(e) => onKeyDown(i, e)}
              onPaste={(e: ClipboardEvent<HTMLInputElement>) => {
                e.preventDefault();
                fill(i, e.clipboardData.getData("text"));
              }}
              ref={(el) => {
                boxes.current[i] = el;
              }}
              size={1}
              value={digit}
            />
          ))}
        </div>
        <SubmitButton pending={pending}>Verify and continue</SubmitButton>
      </form>
      <FormError>{error}</FormError>
      <div className="flex justify-between text-[13.5px] text-muted-foreground">
        {wait > 0 ? (
          <span>
            Resend code in <b className="text-prose">{`${Math.floor(wait / 60)}:${String(wait % 60).padStart(2, "0")}`}</b>
          </span>
        ) : (
          <button className={linkClass} onClick={() => void resend()} type="button">
            Resend code
          </button>
        )}
        <Link className={linkClass} href="/sign-up">
          Use a different email
        </Link>
      </div>
    </AuthScreen>
  );
}
