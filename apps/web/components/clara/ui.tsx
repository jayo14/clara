import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "./icons";

/* Small pieces every Clara screen shares. Sizes follow the design: borders sit outside the content box. */

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("rounded-[24px] border bg-card", className)} {...props} />;
}

export const pillClass =
  "box-content inline-flex min-h-5 items-center gap-1.5 rounded-full border border-line-pill bg-card px-3.5 py-2 font-medium text-[13px] text-ink-soft";

export function Pill({ className, ...props }: ComponentProps<"span">) {
  return <span className={cn(pillClass, className)} {...props} />;
}

export function PillButton({ className, ...props }: ComponentProps<"button">) {
  return <button className={cn(pillClass, "hover:border-primary disabled:opacity-60", className)} type="button" {...props} />;
}

export function Label({ className, ...props }: ComponentProps<"span">) {
  return <span className={cn("font-semibold text-[12px] text-label", className)} {...props} />;
}

export const primaryClass = "rounded-full bg-primary font-semibold text-[14px] text-white hover:bg-primary/90 disabled:opacity-60";
export const outlineClass = "rounded-full border border-line-pill bg-card font-medium text-[14px] hover:border-primary disabled:opacity-60";

export function LiveDot({ className }: { readonly className?: string }) {
  return (
    <span className={cn("mr-1.5 inline-block size-1.75 animate-live rounded-full bg-live motion-reduce:animate-none", className)} />
  );
}

/** The round marks beside a step: filled for now, hollow for later. Drawn, so every font shows the same size. */
export function Dot({ hollow = false, className }: { readonly hollow?: boolean; readonly className?: string }) {
  return <span aria-hidden="true" className={cn("inline-block size-2.5 flex-none rounded-full", hollow ? "border-[1.25px] border-current" : "bg-current", className)} />;
}

export type ChipTone = "sage" | "honey" | "rose" | "linen";

const CHIP: Record<ChipTone, string> = {
  sage: "bg-sage text-primary",
  honey: "bg-honey text-honey-ink",
  rose: "bg-rose text-rose-ink",
  linen: "bg-linen text-ink-mid",
};

export function Chip({ tone, className, children }: { readonly tone: ChipTone; readonly className?: string; readonly children: ReactNode }) {
  return (
    <span className={cn("whitespace-nowrap rounded-full px-3 py-1.25 font-semibold text-[12px]", CHIP[tone], className)}>{children}</span>
  );
}

/** The big serif title a page opens with. */
export function PageTitle({ className, ...props }: ComponentProps<"h1">) {
  return <h1 className={cn("font-normal font-serif text-[40px]", className)} {...props} />;
}

export function RoundSend({ size = 40, icon = 18, className, ...props }: ComponentProps<"button"> & { readonly size?: number; readonly icon?: number }) {
  return (
    <button
      className={cn("flex flex-none items-center justify-center rounded-full bg-primary text-white disabled:opacity-60", className)}
      style={{ width: size, height: size }}
      type="submit"
      {...props}
    >
      <Icon name="send" size={icon} />
    </button>
  );
}
