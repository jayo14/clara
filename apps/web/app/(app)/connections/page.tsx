import { ConnectionsView } from "./connections-view";
import { loadConnections } from "./load";

export const metadata = { title: "Connections" };

export default async function ConnectionsPage() {
  return <ConnectionsView {...await loadConnections()} />;
}
