"use client";

import { MessageResponse } from "@/components/ai-elements/message";

export function MarkdownPreview({ text }: { readonly text: string }) {
  return (
    <div className="rounded-lg border px-6 py-5">
      <MessageResponse>{text}</MessageResponse>
    </div>
  );
}
