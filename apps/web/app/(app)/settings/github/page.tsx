import Link from "next/link";
import { getDb } from "../../../../../shared/db/client";
import { githubConnection } from "../../../../../shared/github-auth";
import { githubSignInEnabled, requireUser } from "@/lib/server";
import { GitHubConnect } from "./github-connect";

export const metadata = { title: "GitHub · Clara" };

export default async function GitHubSettingsPage() {
  const user = await requireUser();
  const connection = await githubConnection(await getDb(), user.userId);
  return (
    <main className="mx-auto w-full max-w-2xl space-y-8 px-4 py-10">
      <div className="space-y-2">
        <Link className="text-muted-foreground text-sm hover:underline" href="/">
          ← Back to Clara
        </Link>
        <h1 className="font-semibold text-2xl">GitHub</h1>
        <p className="text-muted-foreground text-sm">
          Connect GitHub so Clara can clone your repositories into an isolated workspace, work on a feature branch and
          open pull requests as you. She never pushes to a repository's default branch, and every push or pull request
          waits for your approval.
        </p>
      </div>
      {githubSignInEnabled() ? (
        <GitHubConnect connection={connection} />
      ) : (
        <p className="rounded-lg border px-3 py-2.5 text-sm">
          GitHub isn't set up on this deployment yet. Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET (see .env.example).
        </p>
      )}
    </main>
  );
}
