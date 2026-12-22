import { checksFor, editedCells } from "@shared/artifacts/present";
import { artifactVersions, getArtifact } from "@shared/artifacts/registry";
import { answer, person, refuse } from "@/lib/api";
import { toView } from "@/lib/artifacts";
import type { FileDetail } from "@/lib/work-types";

/** What one delivered file holds, how it was checked, and its other versions. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const me = await person();
  if (me instanceof Response) return me;
  const file = await getArtifact(me.db, me.userId, (await params).id);
  if (!file) return refuse(404, "Not found.");
  const versions = await artifactVersions(me.db, file);
  const before = versions.find((v) => v.version < file.version);
  const detail: FileDetail = {
    file: await toView(file),
    inspection: file.inspection,
    checks: checksFor(file.inspection, file.warnings, file.size),
    versions: versions.map((v) => ({ id: v.id, version: v.version, createdAt: v.createdAt.toISOString() })),
    edited: file.inspection.kind === "xlsx" && before?.inspection.kind === "xlsx" ? editedCells(before.inspection, file.inspection) : {},
  };
  return answer(detail);
}
