import { symmetricEncrypt } from "better-auth/crypto";
import { describe, expect, it } from "vitest";
import { createAuth } from "../shared/auth";
import { googleScopesFor } from "../shared/connectors/catalog";
import { googleAccessToken, googleConnectorsFor, googleLink } from "../shared/connectors/google";
import { account } from "../shared/db/schema";
import { addUser, testDb } from "./helpers/db";

const secret = "s".repeat(40);
const google = { clientId: "gid", clientSecret: "gsec" };

describe("Google connectors", { timeout: 20_000 }, () => {
  it("covers only the services the grant includes", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    expect(await googleConnectorsFor(db, "u1")).toEqual([]);
    expect(await googleLink(db, "u1")).toEqual({ linked: false, connectors: [], linkedAt: null });
    await db.insert(account).values({
      id: "g1",
      accountId: "goog-1",
      providerId: "google",
      userId: "u1",
      accessToken: "x",
      scope: googleScopesFor(["gmail", "calendar"]).join(" "),
    });
    expect(await googleConnectorsFor(db, "u1")).toEqual(["gmail", "calendar"]);
    expect(await googleLink(db, "u1")).toMatchObject({ linked: true, connectors: ["gmail", "calendar"] });
  });

  it("hands trusted code a live token for its owner only", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    await addUser(db, "u2");
    const expires = new Date(Date.now() + 3600_000);
    await db.insert(account).values({
      id: "g1",
      accountId: "goog-1",
      providerId: "google",
      userId: "u1",
      accessToken: await symmetricEncrypt({ key: secret, data: "ya29.token" }),
      accessTokenExpiresAt: expires,
      scope: googleScopesFor(["drive"]).join(" "),
    });
    const auth = createAuth(db, { secret, google });
    expect(await googleAccessToken(auth, db, "u1")).toEqual({ token: "ya29.token", expiresAt: expires.getTime() });
    expect(await googleAccessToken(auth, db, "u2")).toBeNull();
  });
});
