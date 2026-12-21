import { AgentChat } from "@/app/_components/agent-chat";
import { requireUser } from "@/lib/server";

export default async function Page() {
  await requireUser();
  return <AgentChat />;
}
