import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { KeyRing } from "../../shared/crypto";
import type { Db } from "../../shared/db/client";
import { schema, user } from "../../shared/db/schema";

/** A real Postgres (PGlite, in memory) with Clara's migrations applied. */
export async function testDb(): Promise<Db> {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: join(import.meta.dirname, "../../drizzle") });
  return db as unknown as Db;
}

export function testRing(version = 1): KeyRing {
  return { current: { version, key: randomBytes(32) }, previous: [] };
}

export async function addUser(db: Db, id: string): Promise<void> {
  await db.insert(user).values({ id, name: id, email: `${id}@example.com` });
}
