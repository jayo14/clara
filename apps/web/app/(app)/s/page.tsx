import { getDb } from "../../../../shared/db/client";
import { getProject } from "../../../../shared/projects";
import { AgentChat } from "@/app/_components/agent-chat";
import { needsApiKey, requireUser } from "@/lib/server";

export default async function NewSessionPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly project?: string | string[] }>;
}) {
  const user = await requireUser();
  const { project: requested } = await searchParams;
  // Only one of the person's own projects; anything else starts an ordinary chat.
  const project = typeof requested === "string" ? await getProject(await getDb(), user.userId, requested) : null;
  return (
    <AgentChat
      needsKey={await needsApiKey(user.userId)}
      project={project ? { id: project.id, name: project.name } : undefined}
      sessionless
    />
  );
}
