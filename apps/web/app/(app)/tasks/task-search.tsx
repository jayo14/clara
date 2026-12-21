"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

export function TaskSearch({ initial, filter }: { readonly initial: string; readonly filter: string }) {
  const router = useRouter();
  const [text, setText] = useState(initial);
  const sent = useRef(initial);

  useEffect(() => {
    if (text === sent.current) return;
    const timer = setTimeout(() => {
      sent.current = text;
      const query = new URLSearchParams({ ...(filter === "all" ? {} : { show: filter }), ...(text.trim() ? { q: text.trim() } : {}) });
      router.replace(query.size > 0 ? `/tasks?${query}` : "/tasks", { scroll: false });
    }, 200);
    return () => clearTimeout(timer);
  }, [text, filter, router]);

  return (
    <div className="flex items-center gap-2.5 rounded-full border bg-card px-4.5 py-1.5 text-muted-foreground focus-within:border-primary">
      <input
        aria-label="Search tasks"
        className="box-content min-h-10 min-w-0 flex-1 bg-transparent px-0.5 py-px text-[15px] text-foreground outline-none"
        onChange={(e) => setText(e.currentTarget.value)}
        placeholder="Search tasks"
        type="search"
        value={text}
      />
    </div>
  );
}
