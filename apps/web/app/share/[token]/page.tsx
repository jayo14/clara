import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { canShowInline, describeInspection } from "@shared/artifacts/present";
import { getArtifact } from "@shared/artifacts/registry";
import { getDb } from "@shared/db/client";
import { listDesign } from "@shared/design";
import { openShare } from "@shared/share";
import { taskFor } from "@shared/tasks";
import { primaryClass } from "@/components/clara/ui";
import { frameDocument } from "@/lib/frame";
import { cn } from "@/lib/utils";

// A link works for whoever holds it, so it must not reach search engines or other sites.
export const metadata: Metadata = { title: "Shared with you", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/** One file or canvas someone chose to share. Nothing else of theirs is reachable from here. */
export default async function SharePage({ params }: { readonly params: Promise<{ readonly token: string }> }) {
  const { token } = await params;
  const db = await getDb();
  const share = await openShare(db, token);
  if (!share) notFound();
  const at = `/share/${encodeURIComponent(token)}/file`;

  if (share.kind === "artifact") {
    const file = await getArtifact(db, share.ownerId, share.targetId);
    if (!file) notFound();
    return (
      <Shell action={<a className={cn(primaryClass, "px-5 py-2.75")} download={file.name} href={at}>Download</a>} detail={describeInspection(file.inspection)} title={file.name}>
        {canShowInline(file.format) ? <iframe className="min-h-[75dvh] w-full rounded-[20px] border bg-card" src={`${at}?inline=1`} title={file.name} /> : <p className="rounded-[20px] border bg-card p-8 text-center text-[14px] text-muted-foreground">Download the file to open it.</p>}
      </Shell>
    );
  }
  const [items, task] = await Promise.all([listDesign(db, share.ownerId, share.targetId), taskFor(db, share.ownerId, share.targetId)]);
  const frames = items.flatMap(({ id, data }) => (data.kind === "frame" && data.html ? [{ id, ...data }] : []));
  return (
    <Shell detail={`${frames.length} ${frames.length === 1 ? "frame" : "frames"}`} title={task?.title ?? "Design"}>
      <div className="flex flex-col gap-10">
        {frames.map((f) => (
          <figure key={f.id}>
            <figcaption className="mb-2 font-semibold text-[13px] text-muted-foreground">{f.name}</figcaption>
            <div className="max-w-full overflow-auto rounded-[14px] border bg-background">
              <iframe className="block border-0" sandbox="" srcDoc={frameDocument(f.html)} style={{ width: f.width, height: f.height }} title={f.name} />
            </div>
          </figure>
        ))}
      </div>
    </Shell>
  );
}

function Shell({ title, detail, action, children }: { readonly title: string; readonly detail: string; readonly action?: ReactNode; readonly children: ReactNode }) {
  return (
    <main className="mx-auto flex max-w-300 flex-col gap-6 px-5 py-8 sm:px-10">
      <span className="font-medium font-serif text-[24px] text-primary">Clara</span>
      <header className="flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="break-words font-serif text-[32px]">{title}</h1>
          <p className="text-[14px] text-muted-foreground">{detail}</p>
        </div>
        {action}
      </header>
      {children}
    </main>
  );
}
