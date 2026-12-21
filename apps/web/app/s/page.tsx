import { AgentChat } from "@/app/_components/agent-chat";
import { needsApiKey, requireUser } from "@/lib/server";

export default async function NewSessionPage() {
  const user = await requireUser();
  return <AgentChat sessionless needsKey={await needsApiKey(user.userId)} />;
}
