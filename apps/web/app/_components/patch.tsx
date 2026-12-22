import type { PatchRow } from "@/lib/patch";
import { cn } from "@/lib/utils";

export { patchRows } from "@/lib/patch";

const SIGN = { add: "+", remove: "−", same: "" } as const;

/** A short diff without line numbers, as the side panel shows it. */
export function PatchLines({ rows }: { readonly rows: readonly PatchRow[] }) {
  return (
    <span className="block py-1 font-mono text-[12.5px] leading-[1.7]">
      {rows.map((r) => (
        <span className={cn("block truncate px-3.5", r.kind === "add" ? "bg-[#DDEBDD] text-primary" : r.kind === "remove" ? "bg-rose text-[#7A2A1E]" : "text-ink-mid")} key={`${r.kind}${r.line}`}>
          {r.kind === "add" ? "+" : r.kind === "remove" ? "-" : " "} {r.text.trim()}
        </span>
      ))}
    </span>
  );
}

export function PatchTable({ rows }: { readonly rows: readonly PatchRow[] }) {
  return (
    <div className="overflow-x-auto py-1.5 font-mono text-[12.5px]">
      <div className="w-fit min-w-full">
        {rows.map((r) => (
          <div className={cn("flex leading-[1.75]", r.kind === "add" ? "bg-[#E1EEDD] text-[#14391F]" : r.kind === "remove" ? "bg-[#F6E0DA] text-[#7A2A1E]" : "text-ink-mid")} key={`${r.kind}${r.line}`}>
            <span className="box-content w-11 flex-none select-none pr-2.5 text-right text-faint">{r.line}</span>
            <span className="w-4 flex-none select-none">{SIGN[r.kind]}</span>
            <span className="whitespace-pre pr-3.5">{r.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
