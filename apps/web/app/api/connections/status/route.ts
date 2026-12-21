import { appStatuses } from "@shared/connectors/status";
import { getDb } from "@shared/db/client";
import { currentUser, getAuth } from "@/lib/server";

/** Each app's standing, for the window that waits while the person approves access in another. */
export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const statuses = await appStatuses(await getAuth(), await getDb(), user.userId, process.env);
  return Response.json({ statuses }, { headers: { "cache-control": "private, no-store" } });
}
