import { AuthScreen } from "@/components/clara/auth";
import { signInMethods } from "@/lib/server";
import { ForgotForm } from "./forgot-form";

export const metadata = { title: "Forgot your password?" };
// Whether email is set up is read when the page is asked for, not at build time.
export const dynamic = "force-dynamic";

export default function ForgotPasswordPage() {
  return (
    <AuthScreen back={{ text: "Back to log in", href: "/sign-in" }} lead="Enter your email and we'll send a link to reset it." title="Forgot your password?">
      <ForgotForm canSend={signInMethods().email} />
    </AuthScreen>
  );
}
