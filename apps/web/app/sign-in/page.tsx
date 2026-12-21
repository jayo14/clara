import { redirect } from "next/navigation";
import { currentUser, githubSignInEnabled } from "@/lib/server";
import { SignInForm } from "./sign-in-form";

export const metadata = { title: "Sign in · Clara" };

export default async function SignInPage() {
  if (await currentUser()) redirect("/");
  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="space-y-1 text-center">
          <h1 className="font-semibold text-2xl">Clara</h1>
          <p className="text-muted-foreground text-sm">Sign in to give Clara an objective.</p>
        </div>
        <SignInForm github={githubSignInEnabled()} />
      </div>
    </main>
  );
}
