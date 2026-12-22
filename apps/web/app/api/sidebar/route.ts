import { answer, person } from "@/lib/api";
import { loadSidebar } from "@/lib/sidebar";

/** The sidebar's recent tasks and open count, for refreshing it without leaving a live chat. */
export async function GET(): Promise<Response> {
  const me = await person();
  return me instanceof Response ? me : answer(await loadSidebar(me.db, me.userId));
}
