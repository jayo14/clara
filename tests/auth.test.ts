import { describe, expect, it } from "vitest";
import { authEnvFromProcess, createAuth } from "../shared/auth";
import { webSessionAuth, WEB_AUTHENTICATOR } from "../agent/lib/web-auth";
import { testDb } from "./helpers/db";

const env = { secret: "x".repeat(40), baseURL: "http://localhost:3000" };

async function signUp() {
  const auth = createAuth(await testDb(), env);
  const res = await auth.api.signUpEmail({
    body: { email: "ada@example.com", password: "correct horse battery", name: "Ada" },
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
