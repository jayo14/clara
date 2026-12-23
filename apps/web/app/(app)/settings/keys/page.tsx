import { keySettings } from "@shared/key-actions";
import { FREE_PROVIDERS, isFreeProvider, PROVIDER_IDS, PROVIDERS } from "@shared/providers";
import { localModelFromEnv } from "@shared/models";
import { getKeyStore, requireUser } from "@/lib/server";
import { KeysManager } from "./keys-manager";

export const metadata = { title: "API keys" };

export default async function KeysPage() {
  const user = await requireUser();
  const settings = await keySettings(await getKeyStore(), user.userId, localModelFromEnv()?.modelId ?? null);
  const providers = [...FREE_PROVIDERS, ...PROVIDER_IDS.filter((id) => !isFreeProvider(id))].map((id) => ({
    id,
    label: PROVIDERS[id].label,
    hint: PROVIDERS[id].hint,
    docsUrl: PROVIDERS[id].docsUrl,
    free: isFreeProvider(id),
  }));
  return (
    <div className="flex flex-col gap-6">
      <div className="space-y-2">
        <h2 className="font-serif text-[26px]">API keys</h2>
        <p className="text-muted-foreground text-sm">
          Clara and every agent she starts run on your own provider key. Keys are encrypted before they are
          stored, are never shown again after you save them, and are used only for your sessions.
          To pay nothing, add a free Gemini key, and an OpenRouter key as a backup.
        </p>
      </div>
      <KeysManager providers={providers} settings={settings} />
    </div>
  );
}
