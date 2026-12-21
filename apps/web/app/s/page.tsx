import { AgentChat } from "@/app/_components/agent-chat";
import { requireUser } from "@/lib/server";

export default async function NewSessionPage() {
  await requireUser();
  return <AgentChat sessionless />;
}
