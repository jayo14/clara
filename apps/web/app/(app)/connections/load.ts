import "server-only";
import { requestedConnectors } from "@shared/connectors/settings";
import { appStatuses } from "@shared/connectors/status";
import { pageContext } from "@/lib/page";
import { getAuth } from "@/lib/server";

export async function loadConnections() {
  const { user, db } = await pageContext();
  const [statuses, requested] = await Promise.all([appStatuses(await getAuth(), db, user.userId, process.env), requestedConnectors(db, user.userId)]);
  return { statuses, requested };
}
