"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { saveTimezoneAction } from "./actions";

/** Tells the server which timezone this person is in, so times read right everywhere. */
export function SyncTimezone({ saved }: { readonly saved: string }) {
  const router = useRouter();
  useEffect(() => {
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (here && here !== saved) void saveTimezoneAction(here).then(() => router.refresh()).catch(() => undefined);
  }, [saved, router]);
  return null;
}
