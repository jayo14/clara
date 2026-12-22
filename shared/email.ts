/**
 * Account email: sign-up codes and password links. Sent through Resend's REST API, so no SDK is
 * bundled. Without it, local development prints the message instead; a deployment says so.
 */

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export type SendEmail = (message: EmailMessage) => Promise<void>;

export class EmailNotConfigured extends Error {
  constructor() {
    super("Clara can't send email yet: set RESEND_API_KEY and CLARA_EMAIL_FROM.");
    this.name = "EmailNotConfigured";
  }
}

export function emailFromEnv(env: NodeJS.ProcessEnv = process.env, request: typeof fetch = fetch): SendEmail | undefined {
  const { RESEND_API_KEY: key, CLARA_EMAIL_FROM: from } = env;
  if (key && from) {
    return async ({ to, subject, text }) => {
      const res = await request("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({ from, to: [to], subject, text }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`The email provider answered ${res.status}.`);
    };
  }
  if (env.NODE_ENV === "development" && !env.VERCEL) {
    return async ({ subject, text }) => console.info(`\n[clara] Email isn't set up, so here is the message.\n${subject}\n${text}\n`);
  }
  return undefined;
}

export const codeEmail = (to: string, code: string, minutes: number): EmailMessage => ({
  to,
  subject: `${code} is your Clara code`,
  text: `Your Clara code is ${code}.\n\nIt works for ${minutes} minutes. If you didn't ask for it, ignore this email.`,
});

export const resetEmail = (to: string, url: string, minutes: number): EmailMessage => ({
  to,
  subject: "Reset your Clara password",
  text: `Open this link to choose a new password:\n\n${url}\n\nIt works for ${minutes} minutes and only once. If you didn't ask for it, ignore this email and your password stays the same.`,
});
