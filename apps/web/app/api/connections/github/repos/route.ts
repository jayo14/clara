import { getDb } from "@shared/db/client";
import { GitHubClient } from "@shared/github";
import { githubAccessFor } from "@shared/github-auth";
import { currentUser, getAuth } from "@/lib/server";

/** The person's repositories, newest push first, so they can pick which ones Clara may use. */
export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const access = await githubAccessFor(await getAuth(), await getDb(), user.userId).catch(() => null);
  if (!access) return Response.json({ error: "GitHub isn't connected." }, { status: 409 });
  try {
    const repos = await new GitHubClient(access.token).listRepos();
    return Response.json({ repos }, { headers: { "cache-control": "private, no-store" } });
  } catch {
    return Response.json({ error: "GitHub didn't answer. Try again in a moment." }, { status: 502 });
  }
}
