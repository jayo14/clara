"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PillButton, pillClass } from "@/components/clara/ui";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

const PAGES = [
  { href: "/settings/keys", label: "API keys" },
  { href: "/settings/routines", label: "Routines" },
  { href: "/settings/autonomy", label: "Autonomy" },
  { href: "/settings/memory", label: "Memory" },
  { href: "/settings/devices", label: "Devices" },
  { href: "/projects", label: "Projects" },
];

export function SettingsNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Settings" className="flex flex-wrap gap-2">
      {PAGES.map(({ href, label }) => (
        <Link
          aria-current={pathname === href ? "page" : undefined}
          className={cn(pillClass, pathname === href ? "border-primary bg-primary text-white" : "hover:border-primary")}
          href={href}
          key={href}
        >
          {label}
        </Link>
      ))}
      <PillButton className="sm:ml-auto" onClick={() => void authClient.signOut({ fetchOptions: { onSuccess: () => window.location.assign("/sign-in") } })}>
        Sign out
      </PillButton>
    </nav>
  );
}
