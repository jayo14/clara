import "server-only";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { authEnvFromProcess, createAuth, signedInUser, type ClaraAuth, type SignedInUser } from "@shared/auth";
import { emailFromEnv } from "@shared/email";
import { keyRingFromEnv } from "@shared/crypto";
import { getDb } from "@shared/db/client";
import { KeyStore } from "@shared/keys";

let auth: Promise<ClaraAuth> | undefined;

/** Better Auth for the web app. nextCookies() lets server actions set session cookies. */
export function getAuth(): Promise<ClaraAuth> {
  auth ??= (async () => createAuth(await getDb(), authEnvFromProcess(), { plugins: [nextCookies()] }))();
  auth.catch(() => {
    auth = undefined;
  });
  return auth;
}

export async function currentUser(): Promise<SignedInUser | null> {
  // Read headers first: it marks the route dynamic before any database work.
  const requestHeaders = await headers();
  return signedInUser(await getAuth(), requestHeaders);
}

/** For pages and actions that need a person: redirects to sign-in otherwise. */
export async function requireUser(): Promise<SignedInUser> {
  const user = await currentUser();
  if (!user) redirect("/sign-in");
  return user;
}

let keys: Promise<KeyStore> | undefined;

export function getKeyStore(): Promise<KeyStore> {
  keys ??= (async () => new KeyStore(await getDb(), keyRingFromEnv()))();
  keys.catch(() => {
    keys = undefined;
  });
  return keys;
}

export function githubSignInEnabled(): boolean {
  return Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET);
}

/** Which ways to sign in this deployment has set up. */
export function signInMethods(): { github: boolean; google: boolean; email: boolean } {
  return {
    github: githubSignInEnabled(),
    google: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    email: emailFromEnv() !== undefined,
  };
}

/** True when this person has no saved key and the platform key isn't available to them. */
export async function needsApiKey(userId: string): Promise<boolean> {
  const { platformFallbackAllowed } = await import("@shared/model-routing");
  const { localModelFromEnv } = await import("@shared/models");
  if (platformFallbackAllowed() || localModelFromEnv()) return false;
  return (await (await getKeyStore()).activeProvider(userId)) === null;
}
