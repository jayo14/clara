"use client";

import type { ArtifactView } from "@/lib/artifacts";
import type { FileDetail } from "@/lib/work-types";
import { useTask } from "../session";

const field = "max-w-full rounded-full border border-line-pill bg-card px-2.5 py-0.5 text-[12px]";

/** Which file and version is open. Shown only when there is a choice. */
export function FilePicker({ files, detail }: { readonly files: readonly ArtifactView[]; readonly detail: FileDetail }) {
  const { view, show } = useTask();
  if (files.length < 2 && detail.versions.length < 2) return null;
  const same = files.find((f) => f.name === detail.file.name);
  return (
    <div className="flex flex-none flex-wrap items-center gap-2">
      {files.length > 1 ? (
        <select aria-label="File" className={field} onChange={(e) => show(view, e.target.value)} value={same?.id ?? detail.file.id}>
          {files.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      ) : null}
      {detail.versions.length > 1 ? (
        <select aria-label="Version" className={field} onChange={(e) => show(view, e.target.value)} value={detail.file.id}>
          {detail.versions.map((v) => (
            <option key={v.id} value={v.id}>
              Version {v.version}
            </option>
          ))}
        </select>
      ) : null}
    </div>
  );
}
