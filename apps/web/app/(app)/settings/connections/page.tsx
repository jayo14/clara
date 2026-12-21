import Link from "next/link";
import { CONNECTOR_IDS, CONNECTORS, connectorSetup } from "../../../../../shared/connectors/catalog";
import { googleLink } from "../../../../../shared/connectors/google";
import { getDb } from "../../../../../shared/db/client";
import { AppNav } from "@/app/_components/app-nav";
import { requireUser } from "@/lib/server";
import { type ConnectorRow, ConnectionsList } from "./connections-list";

export const metadata = { title: "Connections · Clara" };

export default async function ConnectionsPage() {
  const user = await requireUser();
  const google = await googleLink(await getDb(), user.userId);
  const rows: ConnectorRow[] = CONNECTOR_IDS.map((id) => {
    const c = CONNECTORS[id];
    const setup = connectorSetup(c, process.env);
    return {
      id,
      title: c.title,
      summary: c.summary,
      mode: setup.mode,
      connected: setup.mode === "google" ? google.connectors.includes(id) : false,
    };
  });
  return (
    <main className="mx-auto w-full max-w-2xl space-y-8 px-4 pt-20 pb-10">
      <AppNav />
      <div className="space-y-2">
        <h1 className="font-semibold text-2xl">Connections</h1>
        <p className="text-muted-foreground text-sm">
          Let Clara work in your own accounts. She reads and drafts on her own; anything that sends, posts, books or
          changes something waits for your approval in the chat. Your credentials are stored encrypted and never shown to
          the model. Repositories are under{" "}
          <Link className="underline underline-offset-4" href="/settings/github">
            GitHub
          </Link>
          .
        </p>
      </div>
      <ConnectionsList googleLinked={google.linked} rows={rows} />
    </main>
  );
}
