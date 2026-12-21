import { AgentChat } from "@/app/_components/agent-chat";
import { needsApiKey, requireUser } from "@/lib/server";

export default async function Page() {
  const user = await requireUser();
  return <AgentChat needsKey={await needsApiKey(user.userId)} />;
}
