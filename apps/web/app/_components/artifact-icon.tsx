import { FileIcon, FileSpreadsheetIcon, FileTextIcon, PresentationIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const TONE: Record<string, string> = {
  docx: "text-blue-600",
  pdf: "text-red-600",
  xlsx: "text-green-700",
  csv: "text-green-700",
  pptx: "text-orange-600",
};

export function ArtifactIcon({ format, className }: { readonly format: string; readonly className?: string }) {
  const Icon =
    format === "xlsx" || format === "csv"
      ? FileSpreadsheetIcon
      : format === "pptx"
        ? PresentationIcon
        : format === "docx" || format === "md" || format === "txt" || format === "pdf"
          ? FileTextIcon
          : FileIcon;
  return <Icon aria-hidden className={cn("size-5 shrink-0", TONE[format] ?? "text-muted-foreground", className)} />;
}
