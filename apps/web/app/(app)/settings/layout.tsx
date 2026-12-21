import type { ReactNode } from "react";
import { PageTitle } from "@/components/clara/ui";
import { pageContext } from "@/lib/page";
import { SettingsNav } from "./settings-nav";

export default async function SettingsLayout({ children }: { readonly children: ReactNode }) {
  const { user } = await pageContext();
  return (
    <div className="mx-auto flex max-w-190 flex-col gap-7 px-5 py-8 sm:px-10 sm:py-12">
      <div className="flex flex-col gap-1.5">
        <PageTitle>Settings</PageTitle>
        <span className="text-[15px] text-muted-foreground">Signed in as {user.email}.</span>
      </div>
      <SettingsNav />
      {children}
    </div>
  );
}
