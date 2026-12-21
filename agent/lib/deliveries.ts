/*
 * Pure checks on what specialists say they delivered. Kept free of runtime imports: the
 * delegate workflow imports it, and workflow bundles can't reach the database driver.
 */

export interface DeliveredFile {
  artifactId: string;
  name: string;
  version: number;
  format: string;
  url: string;
  sourcePath: string | null;
  warnings: string[];
}

const DELIVERABLE = /\.(docx|xlsx|pptx|pdf|csv|md|markdown|txt)$/i;

/**
 * Checks specialists' artifact claims against what was actually published. A claimed office file,
 * PDF or text deliverable that no publish_artifact call stored is reported, so Clara doesn't tell
 * the person a file exists when it doesn't.
 */
export function reconcileDeliveries(
  results: readonly { id: string; artifacts: readonly string[] }[],
  files: readonly DeliveredFile[],
): { files: DeliveredFile[]; unpublished: { assignment: string; claim: string }[] } {
  const matches = (claim: string, f: DeliveredFile) => {
    const c = claim.trim().replace(/^\.\//, "");
    return (
      c === f.url ||
      c.endsWith(f.url) ||
      c === f.artifactId ||
      c === f.name ||
      (f.sourcePath !== null && (c === f.sourcePath || c.endsWith(`/${f.sourcePath}`)))
    );
  };
  const unpublished: { assignment: string; claim: string }[] = [];
  for (const r of results) {
    for (const claim of r.artifacts) {
      if (!DELIVERABLE.test(claim.split("?")[0] ?? claim)) continue;
      if (!files.some((f) => matches(claim, f))) unpublished.push({ assignment: r.id, claim });
    }
  }
  return { files: [...files], unpublished };
}

export function toDelivered(a: {
  id: string;
  name: string;
  version: number;
  format: string;
  sourcePath: string | null;
  warnings: string[];
}): DeliveredFile {
  return { artifactId: a.id, name: a.name, version: a.version, format: a.format, url: `/artifacts/${a.id}`, sourcePath: a.sourcePath, warnings: a.warnings };
}
