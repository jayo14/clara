import { redirect } from "next/navigation";
import { AuthScreen } from "@/components/clara/auth";
import { currentUser, signInMethods } from "@/lib/server";
import { SignInForm } from "./sign-in-form";

export const metadata = { title: "Log in" };

export default async function SignInPage({ searchParams }: { readonly searchParams: Promise<{ readonly error?: string }> }) {
  if (await currentUser()) redirect("/");
  const { error } = await searchParams;
  return (
    <AuthScreen
      corner={{ text: "New to Clara?", link: "Create an account", href: "/sign-up" }}
      lead="Log in to pick up where Clara left off."
      title="Welcome back"
    >
      <SignInForm methods={signInMethods()} socialFailed={Boolean(error)} />
    </AuthScreen>
  );
}
