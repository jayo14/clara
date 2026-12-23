"use client";

import { useEffect, useState } from "react";
import { PillButton } from "@/components/clara/ui";

/** Asks the browser for desktop notifications, which only work after a click. */
export function DesktopNotices() {
  const [state, setState] = useState<NotificationPermission>();
  useEffect(() => {
    if (typeof Notification !== "undefined") setState(Notification.permission);
  }, []);
  if (state !== "default") return null;
  return <PillButton onClick={() => void Notification.requestPermission().then(setState)}>Show notifications on this computer</PillButton>;
}
