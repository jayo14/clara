import { AgentChat } from "@/app/_components/agent-chat";
import { needsApiKey, requireUser } from "@/lib/server";

export default async function SessionPage({
  params,
}: {
  readonly params: Promise<{ readonly sessionId: string }>;
}) {
  const user = await requireUser();
  const { sessionId } = await params;
  return <AgentChat sessionId={sessionId} needsKey={await needsApiKey(user.userId)} />;
}
