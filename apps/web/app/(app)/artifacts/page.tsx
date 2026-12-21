import Link from "next/link";
import { describeInspection, formatBytes } from "../../../../shared/artifacts/present";
import { listArtifacts } from "../../../../shared/artifacts/registry";
import { getDb } from "../../../../shared/db/client";
import { AppNav } from "@/app/_components/app-nav";
import { ArtifactIcon } from "@/app/_components/artifact-icon";
import { requireUser } from "@/lib/server";

export const metadata = { title: "Files · Clara" };

export default async function ArtifactsPage() {
  const user = await requireUser();
  const artifacts = await listArtifacts(await getDb(), user.userId, { latestOnly: true });
  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-4 pt-20 pb-10">
      <AppNav />
      <h1 className="font-semibold text-2xl">Files</h1>
      {artifacts.length === 0 ? (
        <p className="text-muted-foreground text-sm">No files yet. Ask Clara for a report, spreadsheet or deck and it will appear here.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {artifacts.map((a) => (
            <li className="flex items-center gap-3 px-4 py-3" key={a.id}>
              <ArtifactIcon format={a.format} />
              <Link className="min-w-0 flex-1 hover:underline" href={`/artifacts/${a.id}`}>
                <span className="block truncate font-medium">{a.name}</span>
                <span className="block text-muted-foreground text-xs">
                  {describeInspection(a.inspection)} · {formatBytes(a.size)}
                  {a.version > 1 ? ` · v${a.version}` : ""}
                </span>
              </Link>
              <Link className="text-muted-foreground text-xs hover:text-foreground" href={`/s/${encodeURIComponent(a.sessionId)}`}>
                Chat
              </Link>
              <time className="text-muted-foreground text-xs" dateTime={a.createdAt.toISOString()}>
                {a.createdAt.toLocaleDateString()}
              </time>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
