import { redirect } from "next/navigation";
import { AuthScreen } from "@/components/clara/auth";
import { currentUser, signInMethods } from "@/lib/server";
import { SignUpForm } from "./sign-up-form";

export const metadata = { title: "Create your account" };

export default async function SignUpPage() {
  if (await currentUser()) redirect("/");
  return (
    <AuthScreen corner={{ text: "Already have an account?", link: "Log in", href: "/sign-in" }} lead="Meet the hats. It takes a minute." title="Create your account">
      <SignUpForm methods={signInMethods()} />
    </AuthScreen>
  );
}
