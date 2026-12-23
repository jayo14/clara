import { betterAuth, type BetterAuthOptions } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { emailOTP } from "better-auth/plugins";
import type { Db } from "./db/client";
import { account, session, user, verification } from "./db/schema";
import { codeEmail, EmailNotConfigured, emailFromEnv, resetEmail, type SendEmail } from "./email";
import { checkPassword, MIN_PASSWORD } from "./password";

/**
 * Sign-in for the web app (ADR 0006). The same instance verifies the session cookie in
 * the agent's eve channel, so one sign-in covers the UI and every agent route.
 */

export interface AuthEnv {
  secret: string;
  baseURL?: string;
  github?: { clientId: string; clientSecret: string };
  google?: { clientId: string; clientSecret: string };
  /** Absent when this deployment can't send email: addresses then go unverified. */
  sendEmail?: SendEmail;
  /** On a personal Clara, the only addresses that may have an account. */
  owners?: readonly string[];
}

export const CODE_MINUTES = 10;
export const RESET_MINUTES = 30;

export function authEnvFromProcess(env: NodeJS.ProcessEnv = process.env): AuthEnv {
  const secret = env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("BETTER_AUTH_SECRET must be set to at least 32 random characters (openssl rand -base64 32).");
  }
  const github =
    env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET
      ? { clientId: env.GITHUB_CLIENT_ID, clientSecret: env.GITHUB_CLIENT_SECRET }
      : undefined;
  const google =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET }
      : undefined;
  const baseURL = env.BETTER_AUTH_URL ?? (env.VERCEL_URL ? `https://${env.VERCEL_URL}` : undefined);
  const owners = (env.CLARA_OWNER_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return { secret, baseURL, github, google, sendEmail: emailFromEnv(env), ...(owners.length > 0 ? { owners } : {}) };
}

export const GITHUB_SCOPES = ["read:user", "user:email", "repo"] as const;

export function createAuth(db: Db, env: AuthEnv, extra: Pick<BetterAuthOptions, "plugins"> = {}) {
  return betterAuth({
    appName: "Clara",
    secret: env.secret,
    baseURL: env.baseURL,
    database: drizzleAdapter(db, { provider: "pg", schema: { user, session, account, verification } }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD,
      // A code proves the address before the first sign-in, wherever Clara can send one.
      requireEmailVerification: Boolean(env.sendEmail),
      resetPasswordTokenExpiresIn: RESET_MINUTES * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user: person, url }) => {
        if (!env.sendEmail) throw new EmailNotConfigured();
        await env.sendEmail(resetEmail(person.email, url, RESET_MINUTES));
      },
    },
    databaseHooks: {
      user: {
        create: {
          // Covers every way in: password, Google and GitHub.
          before: async (person) => {
            if (env.owners && !env.owners.includes(person.email.toLowerCase())) {
              throw new APIError("FORBIDDEN", { message: "This is a private Clara. Ask its owner to add your address." });
            }
          },
        },
      },
    },
    emailVerification: { autoSignInAfterVerification: true },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const password = ctx.path === "/sign-up/email" ? ctx.body?.password : ctx.path === "/reset-password" ? ctx.body?.newPassword : undefined;
        if (typeof password === "string" && !checkPassword(password).ok) {
          throw new APIError("BAD_REQUEST", { message: `Use at least ${MIN_PASSWORD} characters, with a number.` });
        }
      }),
    },
    // `repo` lets Clara clone, push branches and open pull requests as this person (milestone 5).
    socialProviders: {
      ...(env.github ? { github: { ...env.github, scope: [...GITHUB_SCOPES] } } : {}),
      // Signing in asks Google for the profile only; Connections adds one service's scopes at a time
      // (include_granted_scopes keeps earlier grants). Offline access gives a refresh token.
      ...(env.google ? { google: { ...env.google, accessType: "offline" as const, prompt: "consent" as const } } : {}),
    },
    // OAuth tokens are encrypted at rest with BETTER_AUTH_SECRET.
    account: { encryptOAuthTokens: true },
    session: {
      expiresIn: 60 * 60 * 24 * 14,
      updateAge: 60 * 60 * 24,
      // Short-lived signed cookie cache so the agent channel doesn't query on every request.
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    advanced: { useSecureCookies: env.baseURL?.startsWith("https://") ?? false },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: CODE_MINUTES * 60,
        allowedAttempts: 5,
        storeOTP: "hashed",
        sendVerificationOnSignUp: Boolean(env.sendEmail),
        overrideDefaultEmailVerification: true,
        // Codes confirm an address. They never sign someone up or replace a password.
        disableSignUp: true,
        sendVerificationOTP: async ({ email, otp, type }) => {
          if (type !== "email-verification") return;
          if (!env.sendEmail) throw new EmailNotConfigured();
          await env.sendEmail(codeEmail(email, otp, CODE_MINUTES));
        },
      }),
      ...(extra.plugins ?? []),
    ],
  });
}

export type ClaraAuth = ReturnType<typeof createAuth>;

export interface SignedInUser {
  userId: string;
  email: string;
  name: string;
}

/** Reads the signed-in user from request headers, or null. */
export async function signedInUser(auth: ClaraAuth, headers: Headers): Promise<SignedInUser | null> {
  const result = await auth.api.getSession({ headers });
  if (!result) return null;
  return { userId: result.user.id, email: result.user.email, name: result.user.name };
}
