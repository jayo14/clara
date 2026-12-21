import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { schema } from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

let cached: Promise<Db> | undefined;

/**
 * The app database (Postgres, e.g. Neon from the Vercel Marketplace), from DATABASE_URL.
 * Shared by the web app and the agent runtime; one pool per process.
 */
export function getDb(): Promise<Db> {
  cached ??= (async () => {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. Clara needs Postgres for users, sign-in and API keys.");
    const [{ drizzle }, { default: postgres }] = await Promise.all([import("drizzle-orm/postgres-js"), import("postgres")]);
    const client = postgres(url, { max: 5, prepare: false });
    return drizzle(client, { schema }) as unknown as Db;
  })();
  return cached;
}
