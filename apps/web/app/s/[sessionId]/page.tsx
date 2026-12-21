import { AgentChat } from "@/app/_components/agent-chat";
import { requireUser } from "@/lib/server";

export default async function SessionPage({
  params,
}: {
  readonly params: Promise<{ readonly sessionId: string }>;
}) {
  await requireUser();
  const { sessionId } = await params;
  return <AgentChat sessionId={sessionId} />;
}
