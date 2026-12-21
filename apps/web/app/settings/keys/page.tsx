import Link from "next/link";
import { keySettings } from "../../../../../shared/key-actions";
import { PROVIDER_IDS, PROVIDERS } from "../../../../../shared/providers";
import { getKeyStore, requireUser } from "@/lib/server";
import { KeysManager } from "./keys-manager";

export const metadata = { title: "API keys · Clara" };

export default async function KeysPage() {
  const user = await requireUser();
  const settings = await keySettings(await getKeyStore(), user.userId);
  const providers = PROVIDER_IDS.map((id) => ({
    id,
    label: PROVIDERS[id].label,
    hint: PROVIDERS[id].hint,
    docsUrl: PROVIDERS[id].docsUrl,
  }));
  return (
    <main className="mx-auto w-full max-w-2xl space-y-8 px-4 py-10">
      <div className="space-y-2">
        <Link className="text-muted-foreground text-sm hover:underline" href="/">
          ← Back to Clara
        </Link>
        <h1 className="font-semibold text-2xl">API keys</h1>
        <p className="text-muted-foreground text-sm">
          Clara and every agent she starts run on your own provider key. Keys are encrypted before they are
          stored, are never shown again after you save them, and are used only for your sessions.
        </p>
      </div>
      <KeysManager providers={providers} settings={settings} />
    </main>
  );
}
