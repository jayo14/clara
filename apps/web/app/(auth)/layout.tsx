import Link from "next/link";
import type { ReactNode } from "react";
import { HatAvatar, type HatName } from "@/components/clara/hat";

const HATS: readonly HatName[] = ["researcher", "developer", "document", "designer", "specialist"];

/** Signing in: Clara and her hats on the left, one form on the right. */
export default function AuthLayout({ children }: { readonly children: ReactNode }) {
  return (
    <div className="flex min-h-dvh bg-background">
      <aside className="relative hidden w-140 flex-none flex-col overflow-hidden bg-primary px-13 py-11 text-background lg:flex">
        <span className="font-serif text-[30px]">Clara</span>
        <div className="mt-auto flex flex-col gap-5.5">
          <div className="flex">
            {HATS.map((hat, i) => (
              <span className={`inline-flex rounded-full shadow-[0_0_0_3px_#1F4D36] ${i > 0 ? "-ml-3.5" : ""}`} key={hat}>
                <HatAvatar hat={hat} size={58} />
              </span>
            ))}
          </div>
          <p className="font-serif text-[50px] leading-[1.08]">
            One Clara,
            <br />
            many hats.
          </p>
          <p className="max-w-95 text-[#D5E2D2] text-[16px] leading-[1.55]">
            Give her an objective. She puts on the right hat, does the work, and checks it before it reaches you.
          </p>
        </div>
        <p className="mt-10 border-[rgba(250,247,238,.18)] border-t pt-4.5 text-[#A8C2AE] text-[13px]">Anything that leaves your account asks you first.</p>
        <div aria-hidden="true" className="-top-27.5 -right-27.5 absolute size-80 rounded-full bg-[rgba(250,247,238,.06)]" />
      </aside>
      <main className="flex min-w-0 flex-1 flex-col px-5 py-10 sm:px-14">
        {children}
        <nav aria-label="About Clara" className="flex justify-center gap-4.5 text-[12.5px] text-faint">
          <Link href="/terms">Terms</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/help">Help</Link>
        </nav>
      </main>
    </div>
  );
}
