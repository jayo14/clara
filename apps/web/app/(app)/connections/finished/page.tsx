"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Card, primaryClass } from "@/components/clara/ui";
import { cn } from "@/lib/utils";

/** Where the sign-in window lands. It closes itself; the window that opened it notices the grant. */
export default function FinishedPage() {
  useEffect(() => window.close(), []);
  return (
    <div className="flex min-h-[70vh] items-center justify-center p-6">
      <Card className="flex max-w-105 flex-col items-center gap-4 p-7 text-center">
        <h1 className="font-serif text-[28px]">You can close this window</h1>
        <p className="text-[14px] text-muted-foreground leading-[1.5]">Clara picks up where you left off in the other one.</p>
        <Link className={cn(primaryClass, "px-5 py-2.5")} href="/connections">
          Back to Connections
        </Link>
      </Card>
    </div>
  );
}
