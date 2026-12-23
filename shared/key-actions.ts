import { z } from "zod";
import { type KeyStore, LOCAL_CHOICE, type StoredKeyInfo } from "./keys";
import { checkKeyFormat, normalizeKey, PROVIDERS, ProviderIdSchema, verifyKeyWithProvider, type KeyCheck } from "./providers";

/**
 * The Settings → API keys operations, shared by the web app's server actions and tests.
 * Plaintext keys come in, get checked and sealed; only metadata ever goes back out.
 */

export type ActionResult = { ok: true; message: string } | { ok: false; message: string };

const SaveInput = z.object({ provider: ProviderIdSchema, key: z.string().min(1).max(500) });

export async function saveProviderKey(
  store: KeyStore,
  userId: string,
  input: unknown,
  verify: (provider: z.infer<typeof ProviderIdSchema>, key: string) => Promise<KeyCheck> = verifyKeyWithProvider,
): Promise<ActionResult> {
  const parsed = SaveInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Choose a provider and paste a key." };
  const { provider } = parsed.data;
  const key = normalizeKey(parsed.data.key);
  const formatError = checkKeyFormat(provider, key);
  if (formatError) return { ok: false, message: formatError };

  const check = await verify(provider, key);
  if (!check.ok) return { ok: false, message: check.message };

  await store.save(userId, provider, key);
  // The first key a person adds becomes their default.
  if ((await store.getPreferredProvider(userId)) === null && !(await store.prefersLocal(userId))) await store.setPreferredProvider(userId, provider);
  return { ok: true, message: `${PROVIDERS[provider].label} key saved and verified.` };
}

export async function removeProviderKey(store: KeyStore, userId: string, input: unknown): Promise<ActionResult> {
  const provider = ProviderIdSchema.safeParse(input);
  if (!provider.success) return { ok: false, message: "Unknown provider." };
  await store.remove(userId, provider.data);
  return { ok: true, message: `${PROVIDERS[provider.data].label} key removed.` };
}

export async function choosePreferredProvider(
  store: KeyStore,
  userId: string,
  input: unknown,
  localAvailable = false,
): Promise<ActionResult> {
  if (input === LOCAL_CHOICE) {
    if (!localAvailable) return { ok: false, message: "This Clara has no local model set up." };
    await store.setPreferredProvider(userId, LOCAL_CHOICE);
    return { ok: true, message: "Clara will use the model on this machine." };
  }
  const provider = ProviderIdSchema.safeParse(input);
  if (!provider.success) return { ok: false, message: "Unknown provider." };
  const saved = await store.list(userId);
  if (!saved.some((k) => k.provider === provider.data)) {
    return { ok: false, message: `Add a ${PROVIDERS[provider.data].label} key first.` };
  }
  await store.setPreferredProvider(userId, provider.data);
  return { ok: true, message: `Clara will use ${PROVIDERS[provider.data].label}.` };
}

export interface KeySettings {
  keys: Array<Omit<StoredKeyInfo, "createdAt" | "updatedAt" | "lastUsedAt"> & {
    label: string;
    updatedAt: string;
    lastUsedAt: string | null;
  }>;
  active: z.infer<typeof ProviderIdSchema> | typeof LOCAL_CHOICE | null;
  /** The name of the model on this machine, when one is set up. */
  localModel: string | null;
}

/** What the settings page renders. Serializable, and never contains key material. */
export async function keySettings(store: KeyStore, userId: string, localModel: string | null = null): Promise<KeySettings> {
  const [keys, provider, prefersLocal] = await Promise.all([
    store.list(userId),
    store.activeProvider(userId),
    store.prefersLocal(userId),
  ]);
  const active = localModel && (prefersLocal || provider === null) ? LOCAL_CHOICE : provider;
  return {
    keys: keys.map((k) => ({
      provider: k.provider,
      last4: k.last4,
      label: PROVIDERS[k.provider].label,
      updatedAt: k.updatedAt.toISOString(),
      lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
    })),
    active,
    localModel,
  };
}
