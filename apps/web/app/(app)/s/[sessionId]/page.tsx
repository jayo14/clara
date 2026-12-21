import type { Metadata } from "next";
import { taskFor } from "@shared/tasks";
import { AgentChat } from "@/app/_components/agent-chat";
import { initials, pageContext } from "@/lib/page";
import { needsApiKey } from "@/lib/server";
import { loadWork } from "@/lib/work";
import { isView } from "@/lib/work-types";

interface Props {
  readonly params: Promise<{ readonly sessionId: string }>;
  readonly searchParams: Promise<{ readonly view?: string | string[]; readonly file?: string | string[] }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { user, db } = await pageContext();
  return { title: (await taskFor(db, user.userId, (await params).sessionId))?.title ?? "Task" };
}

export default async function SessionPage({ params, searchParams }: Props) {
  const { user, db } = await pageContext();
  const [{ sessionId }, { view, file }] = await Promise.all([params, searchParams]);
  const [work, needsKey] = await Promise.all([loadWork(db, user.userId, sessionId), needsApiKey(user.userId)]);
  return (
    <AgentChat
      file={typeof file === "string" ? file : undefined}
      key={sessionId}
      needsKey={needsKey}
      person={{ name: user.name, initials: initials(user.name) }}
      sessionId={sessionId}
      view={isView(view) ? view : "task"}
      work={work}
    />
  );
}
