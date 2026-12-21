import type { App, AppGroup } from "@shared/connectors/apps";
import { cn } from "@/lib/utils";
import { HatAvatar } from "./hat";

const TONES: Record<AppGroup, string> = {
  code: "bg-hat-developer text-pine",
  google: "bg-sage text-primary",
  messaging: "bg-hat-growth text-teal-ink",
  social: "bg-hat-designer text-clay-ink",
  work: "bg-hat-document text-[#6B5A2A]",
  payments: "bg-hat-specialist text-[#7A5A0B]",
};

export function AppBadge({ app, className }: { readonly app: App; readonly className?: string }) {
  return (
    <span aria-hidden="true" className={cn("inline-flex size-11 flex-none items-center justify-center rounded-[14px] font-semibold text-[17px] tracking-[-.02em]", TONES[app.group], className)}>
      {app.initials}
    </span>
  );
}

/** Clara beside the app she works in. */
export function ClaraTimes({ app, large, between = "×" }: { readonly app: App; readonly large?: boolean; readonly between?: string }) {
  return (
    <span aria-hidden="true" className="inline-flex items-center gap-2">
      <HatAvatar className="border border-white" hat="clara" size={large ? 52 : 40} />
      <span className={cn("font-serif text-faint", large ? "text-[26px]" : "text-[20px]")}>{between}</span>
      <AppBadge app={app} className={large ? "size-13 rounded-[16px] text-[20px]" : "size-10 rounded-[12px] text-[16px]"} />
    </span>
  );
}
