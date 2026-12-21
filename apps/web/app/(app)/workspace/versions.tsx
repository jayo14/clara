"use client";

import { outlineClass } from "@/components/clara/ui";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export function Versions({ versions }: { readonly versions: readonly { id: string; version: number; when: string }[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className={cn(outlineClass, "min-h-11 flex-1 p-3")} type="button">
          Versions
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        {versions.map((v, i) => (
          <DropdownMenuItem asChild key={v.id}>
            <a download href={`/api/artifacts/${encodeURIComponent(v.id)}/download`}>
              Version {v.version}
              <span className="ml-auto text-[12px] text-muted-foreground">{i === 0 ? "Latest" : v.when}</span>
            </a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
