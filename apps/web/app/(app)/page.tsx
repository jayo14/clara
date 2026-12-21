import { AgentChat } from "@/app/_components/agent-chat";
import { type HomeQuery, loadHome } from "@/lib/home";
import { initials, pageContext } from "@/lib/page";
import { needsApiKey } from "@/lib/server";

export default async function HomePage({ searchParams }: { readonly searchParams: Promise<HomeQuery> }) {
  const { user } = await pageContext();
  const [home, needsKey] = await Promise.all([loadHome(await searchParams), needsApiKey(user.userId)]);
  return <AgentChat home={home} needsKey={needsKey} person={{ name: user.name, initials: initials(user.name) }} />;
}
