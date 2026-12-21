"use client";

import { useEffect, useState } from "react";
import type { HatName } from "@/components/clara/hat";
import type { ArtifactView } from "@/lib/artifacts";
import { useFile } from "@/lib/use-work";
import { type FileDetail, type Surface, surfaceFor } from "@/lib/work-types";
import { useTask } from "../session";

export const downloadUrl = (id: string, inline = false) => `/api/artifacts/${encodeURIComponent(id)}/download${inline ? "?inline=1" : ""}`;

/** The hat that made this kind of work: whoever did it in this task, else the one that would. */
export function useHat(target: string, fallback: HatName): HatName {
  const { work } = useTask();
  return work.runs.findLast((r) => r.target === target && r.status !== "waiting")?.hat ?? fallback;
}

/** The files a view can show, and the one it shows: the picked one, or the newest. */
export function useSurfaceFile(surface: Surface): { files: ArtifactView[]; id: string | undefined; detail: FileDetail | undefined; failed: boolean } {
  const { work, file: picked } = useTask();
  const files = work.files.filter((f) => surfaceFor(f.format) === surface);
  // A picked id may be an older version, which isn't in the list of latest files.
  const newest = files[0]?.id;
  const { detail, failed } = useFile(picked ?? newest);
  const fits = detail && surfaceFor(detail.file.format) === surface;
  const other = useFile(picked && ((detail && !fits) || failed) ? newest : undefined);
  const chosen = fits ? detail : other.detail;
  // Keeps the last version on screen while a new one loads.
  const [last, setLast] = useState<FileDetail>();
  useEffect(() => {
    if (chosen) setLast(chosen);
  }, [chosen]);
  const id = fits || !picked ? (picked ?? newest) : newest;
  const kept = last && surfaceFor(last.file.format) === surface && files.some((f) => f.name === last.file.name) ? last : undefined;
  return { files, id, detail: chosen ?? kept, failed: failed && !newest };
}
