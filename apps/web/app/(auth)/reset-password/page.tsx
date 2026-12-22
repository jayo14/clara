import Link from "next/link";
import { AuthScreen, linkClass } from "@/components/clara/auth";
import { ResetForm } from "./reset-form";

export const metadata = { title: "Choose a new password", referrer: "no-referrer" as const };

export default async function ResetPasswordPage({ searchParams }: { readonly searchParams: Promise<{ readonly token?: string | string[]; readonly error?: string }> }) {
  const { token, error } = await searchParams;
  if (typeof token !== "string" || error) {
    return (
      <AuthScreen back={{ text: "Back to log in", href: "/sign-in" }} lead="Reset links work once, for 30 minutes." title="That link has expired">
        <Link className={linkClass} href="/forgot-password">
          Send a new link
        </Link>
      </AuthScreen>
    );
  }
  return (
    <AuthScreen lead="Pick something you haven't used elsewhere." title="Choose a new password">
      <ResetForm token={token} />
    </AuthScreen>
  );
}
