import { notFound } from "next/navigation";
import { appById } from "@shared/connectors/apps";
import { getGitHubSettings } from "@shared/connectors/settings";
import { pageContext } from "@/lib/page";
import { ConnectDialog } from "../connect-dialog";
import { ConnectionsView } from "../connections-view";
import { loadConnections } from "../load";

interface Props {
  readonly params: Promise<{ readonly app: string }>;
  readonly searchParams: Promise<{ readonly step?: string }>;
}

export async function generateMetadata({ params }: Props) {
  return { title: `Connect ${appById((await params).app)?.name ?? "an app"}` };
}

/** One app's connect steps, over the Connections page. */
export default async function ConnectAppPage({ params, searchParams }: Props) {
  const app = appById((await params).app);
  if (!app) notFound();
  const { user, db } = await pageContext();
  const [connections, settings, { step }] = await Promise.all([loadConnections(), getGitHubSettings(db, user.userId), searchParams]);
  const status = connections.statuses.find((s) => s.id === app.id);
  if (!status) notFound();
  return (
    <>
      <ConnectionsView {...connections} />
      <ConnectDialog
        app={app}
        googleConnected={connections.statuses.filter((s) => s.mode === "google" && s.state !== null).map((s) => s.id)}
        key={app.id}
        requested={connections.requested.includes(app.name)}
        settings={settings}
        start={step === "permissions" || step === "waiting" || step === "scope" ? step : undefined}
        status={status}
      />
    </>
  );
}
