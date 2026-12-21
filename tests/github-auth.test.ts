import { symmetricEncrypt } from "better-auth/crypto";
import { describe, expect, it } from "vitest";
import { createAuth } from "../shared/auth";
import { account } from "../shared/db/schema";
import { githubAccessFor, githubConnection } from "../shared/github-auth";
import { addUser, testDb } from "./helpers/db";

const secret = "s".repeat(40);

describe("githubAccessFor", () => {
  it("returns null without a linked GitHub account", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    expect(await githubAccessFor(createAuth(db, { secret, github: { clientId: "id", clientSecret: "sec" } }), db, "u1")).toBeNull();
  });

  it("decrypts the stored token and reads its scopes", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    await addUser(db, "u2");
    const sealed = await symmetricEncrypt({ key: secret, data: "gho_realtoken" });
    await db.insert(account).values({
      id: "acc1",
      accountId: "123",
      providerId: "github",
      userId: "u1",
      accessToken: sealed,
      scope: "read:user,user:email,repo",
    });
    const auth = createAuth(db, { secret, github: { clientId: "id", clientSecret: "sec" } });
    expect(await githubAccessFor(auth, db, "u1")).toEqual({
      token: "gho_realtoken",
      scopes: ["read:user", "user:email", "repo"],
      canWrite: true,
    });
    // Another user never gets it.
    expect(await githubAccessFor(auth, db, "u2")).toBeNull();
  });

  it("reports connection status without the token", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    expect(await githubConnection(db, "u1")).toEqual({ connected: false, canWrite: false, connectedAt: null });
    await db.insert(account).values({ id: "a", accountId: "1", providerId: "github", userId: "u1", accessToken: "x", scope: "read:user" });
    const status = await githubConnection(db, "u1");
    expect(status).toMatchObject({ connected: true, canWrite: false });
    expect(JSON.stringify(status)).not.toContain('"x"');
  });
});
