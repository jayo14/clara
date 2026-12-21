import "server-only";
import { getDb } from "@shared/db/client";
import { currentUser } from "./server";

const HEADERS = { "Cache-Control": "private, no-store" };

export const answer = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS });

export const refuse = (status: number, error: string) => answer({ error }, status);

/** Answers 204 when the browser already has this version. */
export function answerIfNew(request: Request, body: { version: string }): Response {
  return new URL(request.url).searchParams.get("since") === body.version ? new Response(null, { status: 204, headers: HEADERS }) : answer(body);
}

/** The signed-in person and the database, or the refusal to send instead. */
export async function person(): Promise<{ userId: string; db: Awaited<ReturnType<typeof getDb>> } | Response> {
  const user = await currentUser();
  return user ? { userId: user.userId, db: await getDb() } : refuse(401, "Sign in first.");
}

/** A JSON body. Other content types are refused, so another site can't post one without a preflight. */
export async function jsonBody(request: Request): Promise<unknown> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return undefined;
  return request.json().catch(() => undefined);
}
