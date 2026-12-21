import Link from "next/link";
import type { PptxInspection } from "@shared/artifacts/inspect";
import { checksFor } from "@shared/artifacts/present";
import { artifactVersions, listArtifacts } from "@shared/artifacts/registry";
import type { HatId } from "@shared/hats";
import { allRepoChanges } from "@shared/repo-changes";
import { relativeTime } from "@shared/zoned";
import { describeInspection } from "@shared/artifacts/present";
import { HatAvatar } from "@/components/clara/hat";
import { Card, Dot, outlineClass, PageTitle, primaryClass } from "@/components/clara/ui";
import { pageContext } from "@/lib/page";
import { surfaceFor } from "@/lib/work-types";
import { cn } from "@/lib/utils";
import { Versions } from "./versions";

export const metadata = { title: "Workspace" };

interface Item {
  id: string;
  name: string;
  detail: string;
  badge: string;
  hat: HatId;
  at: Date;
}

const HAT: Record<string, HatId> = { pptx: "document", xlsx: "document", csv: "document" };
const TINT: Partial<Record<HatId, string>> = { document: "bg-hat-document", researcher: "bg-hat-researcher", developer: "bg-hat-developer" };

const plain = (name: string) => name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase());

export default async function WorkspacePage({ searchParams }: { readonly searchParams: Promise<{ readonly item?: string | string[] }> }) {
  const { user, db, timeZone, now } = await pageContext();
  const { item: wanted } = await searchParams;
  const [files, changes] = await Promise.all([listArtifacts(db, user.userId, { latestOnly: true }), allRepoChanges(db, user.userId)]);
  const pulls = changes.filter((c) => c.pullUrl);
  const items: Item[] = [
    ...files.map((f) => ({ id: f.id, name: plain(f.name), detail: `${describeInspection(f.inspection).split(" · ")[0]} · ${relativeTime(f.createdAt, now, timeZone).replace(/^(Yesterday|Just)/, (w) => w.toLowerCase())}`, badge: f.format, hat: HAT[f.format] ?? "researcher", at: f.createdAt })),
    ...pulls.map((c) => ({ id: `${c.sessionId}:${c.repo}`, name: c.commits[0]?.message ?? c.branch, detail: `${c.files.length} ${c.files.length === 1 ? "file" : "files"} · ${c.repo.split("/")[1]}`, badge: "PR", hat: "developer" as const, at: c.updatedAt })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());
  const open = items.find((i) => i.id === wanted) ?? items[0];
  const file = files.find((f) => f.id === open?.id);
  const pull = pulls.find((c) => `${c.sessionId}:${c.repo}` === open?.id);
  const versions = file ? await artifactVersions(db, file) : [];

  return (
    <div className="mx-auto flex max-w-320 flex-wrap items-start gap-6 px-5 py-8 sm:px-10 sm:py-12">
      <section className="flex min-w-0 flex-[1_1_520px] flex-col gap-5.5">
        <div className="flex flex-col gap-1.5">
          <PageTitle className="leading-[normal]">Workspace</PageTitle>
          <span className="text-[15px] text-muted-foreground">Everything Clara has made, each one checked before delivery.</span>
        </div>
        {items.length === 0 ? (
          <Card className="px-5 py-8 text-center text-[14px] text-muted-foreground">Nothing yet. Documents, decks, sheets and pull requests from your tasks collect here.</Card>
        ) : (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {items.map((i) => (
              <li key={i.id}>
                <Link
                  aria-current={i === open ? "true" : undefined}
                  className={cn("flex flex-col gap-3 rounded-[26px] border bg-card p-3 hover:border-primary", i === open && "border-primary shadow-[0_0_0_1px_#1F4D36]")}
                  href={`/workspace?item=${encodeURIComponent(i.id)}`}
                  scroll={false}
                >
                  <span className={cn("flex h-30 flex-col justify-center gap-2 rounded-[18px] p-4", TINT[i.hat])}>
                    <span className="h-2 w-[60%] rounded-[9px] bg-[rgba(31,58,44,.25)]" />
                    <span className="h-2 w-[85%] rounded-[9px] bg-[rgba(31,58,44,.14)]" />
                    <span className="h-2 w-[45%] rounded-[9px] bg-[rgba(31,58,44,.14)]" />
                  </span>
                  <span className="flex items-center gap-2.5 px-1.5 pb-1.5">
                    <HatAvatar hat={i.hat} size={30} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-semibold text-[14px]">{i.name}</span>
                      <span className="truncate text-[12px] text-muted-foreground">{i.detail}</span>
                    </span>
                    <span className="rounded-full bg-sage px-2 py-0.75 font-bold text-[11px] text-primary uppercase">{i.badge}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      {open && (file || pull) ? (
        <aside className="flex w-full flex-col gap-4 rounded-[28px] border bg-card p-5.5 lg:w-90">
          <Link
            className={cn("flex aspect-[314/211] flex-col justify-end rounded-[20px] p-5 hover:opacity-90", file ? "bg-hat-researcher" : "bg-hat-developer")}
            href={file ? `/s/${encodeURIComponent(file.sessionId)}?view=${surfaceFor(file.format)}&file=${encodeURIComponent(file.id)}` : `/s/${encodeURIComponent(pull?.sessionId ?? "")}?view=code`}
          >
            <span className="line-clamp-3 font-serif text-[26px] text-heading">{open.name}</span>
            <span className="text-[#2F4A3A] text-[12px]">{file ? firstPart(file.inspection) : `${pull?.repo} · ${pull?.branch}`}</span>
          </Link>
          <div className="flex flex-col gap-2.5 text-[14px]">
            <span className="font-semibold">Checked by Clara</span>
            {(file ? checksFor(file.inspection, file.warnings, file.size) : [{ ok: true, text: `${pull?.commits.length} ${pull?.commits.length === 1 ? "commit" : "commits"} on its own branch, not ${pull?.base}` }, { ok: true, text: "Opened as a pull request with your approval" }]).map((c) => (
              <span className={c.ok ? undefined : "text-honey-ink"} key={c.text}>
                {c.ok ? <b className="text-primary">✓</b> : <Dot className="mx-px text-honey-dot" />} {c.text}
              </span>
            ))}
          </div>
          <div className="flex gap-2.5">
            {file ? (
              <>
                <a className={cn(primaryClass, "flex min-h-11 flex-1 items-center justify-center p-3")} download={file.name} href={`/api/artifacts/${encodeURIComponent(file.id)}/download`}>
                  Download
                </a>
                <Versions versions={versions.map((v) => ({ id: v.id, version: v.version, when: relativeTime(v.createdAt, now, timeZone) }))} />
              </>
            ) : (
              <>
                <a className={cn(primaryClass, "flex min-h-11 flex-1 items-center justify-center p-3")} href={pull?.pullUrl ?? "#"} rel="noreferrer" target="_blank">
                  View on GitHub
                </a>
                <Link className={cn(outlineClass, "flex min-h-11 flex-1 items-center justify-center p-3")} href={`/s/${encodeURIComponent(pull?.sessionId ?? "")}?view=code`}>
                  Diff
                </Link>
              </>
            )}
          </div>
        </aside>
      ) : null}
    </div>
  );
}

function firstPart(i: { kind: string }): string {
  if (i.kind === "pptx") return `Slide 1 of ${(i as PptxInspection).slides.length}`;
  return describeInspection(i as Parameters<typeof describeInspection>[0]);
}
