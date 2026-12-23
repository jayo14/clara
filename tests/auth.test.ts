import { describe, expect, it } from "vitest";
import { authEnvFromProcess, createAuth } from "../shared/auth";
import { emailFromEnv } from "../shared/email";
import { checkPassword, maskEmail, passwordHint } from "../shared/password";
import { webSessionAuth, WEB_AUTHENTICATOR } from "../agent/lib/web-auth";
import { testDb } from "./helpers/db";

const env = { secret: "x".repeat(40), baseURL: "http://localhost:3000" };

async function signUp() {
  const auth = createAuth(await testDb(), env);
  const res = await auth.api.signUpEmail({
    body: { email: "ada@example.com", password: "correct horse battery 9", name: "Ada" },
    asResponse: true,
  });
  expect(res.status).toBe(200);
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return { auth, cookie };
}

describe("authEnvFromProcess", () => {
  it("requires a long secret", () => {
    expect(() => authEnvFromProcess({})).toThrow(/BETTER_AUTH_SECRET/);
    expect(() => authEnvFromProcess({ BETTER_AUTH_SECRET: "short" })).toThrow();
  });
  it("enables GitHub only with both credentials", () => {
    const secret = "s".repeat(32);
    expect(authEnvFromProcess({ BETTER_AUTH_SECRET: secret, GITHUB_CLIENT_ID: "id" }).github).toBeUndefined();
    expect(
      authEnvFromProcess({ BETTER_AUTH_SECRET: secret, GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: "sec" }).github,
    ).toEqual({ clientId: "id", clientSecret: "sec" });
  });
});

describe("a personal Clara", () => {
  it("lets only its owners make an account", async () => {
    const { owners } = authEnvFromProcess({ BETTER_AUTH_SECRET: "s".repeat(32), CLARA_OWNER_EMAILS: " Ada@example.com, " });
    expect(owners).toEqual(["ada@example.com"]);
    const auth = createAuth(await testDb(), { ...env, owners });
    const join = (email: string) => auth.api.signUpEmail({ body: { email, password: "correct horse battery 9", name: "A" }, asResponse: true });
    expect((await join("eve@example.com")).status).toBe(403);
    expect((await join("ada@example.com")).status).toBe(200);
  });
});

describe("webSessionAuth", () => {
  it("maps a signed-in web session to a user principal", async () => {
    const { auth, cookie } = await signUp();
    const fn = webSessionAuth(async () => auth);
    const ctx = await fn(new Request("http://localhost:3000/eve/v1/session", { headers: { cookie } }));
    expect(ctx).toMatchObject({
      authenticator: WEB_AUTHENTICATOR,
      principalType: "user",
      attributes: { email: "ada@example.com" },
    });
    expect(typeof ctx?.principalId).toBe("string");
  });

  it("skips requests without a valid session", async () => {
    const { auth } = await signUp();
    const fn = webSessionAuth(async () => auth);
    expect(await fn(new Request("http://localhost:3000/eve/v1/session"))).toBeNull();
    const forged = new Request("http://localhost:3000/eve/v1/session", {
      headers: { cookie: "better-auth.session_token=forged.value" },
    });
    expect(await fn(forged)).toBeNull();
  });
});

describe("proving an address", () => {
  const setup = async () => {
    const sent: { to: string; subject: string; text: string }[] = [];
    const auth = createAuth(await testDb(), { ...env, sendEmail: async (m) => void sent.push(m) });
    const body = { email: "ada@example.com", password: "engine no 1", name: "Ada" };
    return { auth, sent, body };
  };

  it("asks for a code before the first sign-in", async () => {
    const { auth, sent, body } = await setup();
    await auth.api.signUpEmail({ body });
    const code = sent.at(-1)?.text.match(/\d{6}/)?.[0] as string;
    await expect(auth.api.signInEmail({ body })).rejects.toThrow(/not verified/i);
    await expect(auth.api.verifyEmailOTP({ body: { email: body.email, otp: code === "000000" ? "000001" : "000000" } })).rejects.toThrow();
    const res = await auth.api.verifyEmailOTP({ body: { email: body.email, otp: code }, asResponse: true });
    expect(res.headers.getSetCookie().some((c) => c.includes("session_token"))).toBe(true);
    expect((await auth.api.signInEmail({ body })).user.email).toBe(body.email);
  });

  it("resets a password once, with the same rules", async () => {
    const { auth, sent, body } = await setup();
    await auth.api.signUpEmail({ body });
    await auth.api.verifyEmailOTP({ body: { email: body.email, otp: sent.at(-1)?.text.match(/\d{6}/)?.[0] as string } });
    await auth.api.requestPasswordReset({ body: { email: body.email, redirectTo: "/reset-password" } });
    expect(sent.at(-1)?.subject).toBe("Reset your Clara password");
    const token = sent.at(-1)?.text.match(/reset-password\/([^?\s]+)/)?.[1] as string;
    await expect(auth.api.resetPassword({ body: { newPassword: "no numbers here", token } })).rejects.toThrow(/with a number/);
    await auth.api.resetPassword({ body: { newPassword: "engine no 2", token } });
    await expect(auth.api.resetPassword({ body: { newPassword: "engine no 3", token } })).rejects.toThrow();
    expect((await auth.api.signInEmail({ body: { ...body, password: "engine no 2" } })).user.email).toBe(body.email);
  });

  it("refuses a weak password at sign-up", async () => {
    const { auth, body } = await setup();
    await expect(auth.api.signUpEmail({ body: { ...body, password: "longenough" } })).rejects.toThrow(/with a number/);
  });
});

describe("account email", () => {
  it("prints locally, sends when configured, and is off otherwise", async () => {
    expect(emailFromEnv({ NODE_ENV: "production" })).toBeUndefined();
    expect(emailFromEnv({ NODE_ENV: "development" })).toBeDefined();
    const calls: unknown[] = [];
    const send = emailFromEnv({ NODE_ENV: "production", RESEND_API_KEY: "k", CLARA_EMAIL_FROM: "Clara <c@example.com>" }, async (...args) => {
      calls.push(args[0]);
      return new Response(null, { status: calls.length === 1 ? 200 : 500 });
    });
    await send?.({ to: "a@example.com", subject: "s", text: "t" });
    expect(calls).toEqual(["https://api.resend.com/emails"]);
    await expect(send?.({ to: "a@example.com", subject: "s", text: "t" })).rejects.toThrow("500");
  });

  it("masks addresses and grades passwords", () => {
    expect(maskEmail("john@gmail.com")).toBe("jo•••@gmail.com");
    expect([checkPassword("abc").strength, checkPassword("abcdefg1").strength, checkPassword("abcdefg1!").strength]).toEqual([1, 3, 4]);
    expect(passwordHint("abcdefg1")).toBe("Good. Add a symbol to make it strong.");
  });
});
