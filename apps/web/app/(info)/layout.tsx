import Link from "next/link";
import type { ReactNode } from "react";

/** Plain pages anyone can read, signed in or not. */
export default function InfoLayout({ children }: { readonly children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-175 flex-col gap-8 px-5 py-10 sm:px-8">
      <header className="flex items-center gap-5">
        <Link className="font-medium font-serif text-[28px] text-primary" href="/">
          Clara
        </Link>
        <nav aria-label="About Clara" className="ml-auto flex gap-4.5 text-[13px] text-ink-dim">
          <Link href="/terms">Terms</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/help">Help</Link>
        </nav>
      </header>
      <main className="flex flex-col gap-4 text-[15px] text-ink-soft leading-[1.6] [&_a]:underline [&_a]:underline-offset-3 [&_h1]:font-serif [&_h1]:text-[40px] [&_h1]:text-foreground [&_h1]:leading-[1.15] [&_h2]:mt-4 [&_h2]:font-medium [&_h2]:font-serif [&_h2]:text-[24px] [&_h2]:text-foreground [&_li]:mt-1.5 [&_ul]:list-disc [&_ul]:pl-5">{children}</main>
    </div>
  );
}
