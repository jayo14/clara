"use client";

import Link from "next/link";
import { authClient } from "@/lib/auth-client";

/** Top-left navigation shown on every signed-in page. */
export function AppNav() {
  return (
    <nav className="fixed top-3 left-6 z-30 flex items-center gap-4 text-muted-foreground text-sm">
      <Link className="font-medium text-foreground" href="/">
        Clara
      </Link>
      <Link className="hover:text-foreground" href="/chats">
        Chats
      </Link>
      <Link className="hover:text-foreground" href="/projects">
        Projects
      </Link>
      <Link className="hover:text-foreground" href="/artifacts">
        Files
      </Link>
      <Link className="hover:text-foreground" href="/settings/memory">
        Memory
      </Link>
      <Link className="hover:text-foreground" href="/settings/autonomy">
        Autonomy
      </Link>
      <Link className="hover:text-foreground" href="/settings/keys">
        API keys
      </Link>
      <Link className="hover:text-foreground" href="/settings/connections">
        Connections
      </Link>
      <Link className="hover:text-foreground" href="/settings/devices">
        Devices
      </Link>
      <Link className="hover:text-foreground" href="/settings/github">
        GitHub
      </Link>
      <button
        className="hover:text-foreground"
        onClick={() =>
          void authClient.signOut({ fetchOptions: { onSuccess: () => window.location.assign("/sign-in") } })
        }
        type="button"
      >
        Sign out
      </button>
    </nav>
  );
}
