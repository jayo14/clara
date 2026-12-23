import { and, eq } from "drizzle-orm";
import { decryptSecret, encryptSecret, secretAad, type KeyRing } from "./crypto";
import type { Db } from "./db/client";
import { providerKey, userSettings } from "./db/schema";
import { checkKeyFormat, last4, normalizeKey, PROVIDER_IDS, PROVIDER_PRIORITY, type ProviderId } from "./providers";

/** Stored as the preferred provider when someone picks this Clara's own local model over their keys. */
export const LOCAL_CHOICE = "local";

export interface StoredKeyInfo {
  provider: ProviderId;
  last4: string;
  createdAt: Date;
  updatedAt: Date;
  lastUsedAt: Date | null;
}

/**
 * BYOK key store. The only place plaintext keys are encrypted or decrypted.
 * Callers get metadata (last 4 characters, dates) unless they ask for a key
 * by user and provider from trusted runtime code.
 */
export class KeyStore {
  constructor(
    private readonly db: Db,
    private readonly ring: KeyRing,
  ) {}

  async save(userId: string, provider: ProviderId, rawKey: string): Promise<StoredKeyInfo> {
    const key = normalizeKey(rawKey);
    const formatError = checkKeyFormat(provider, key);
    if (formatError) throw new Error(formatError);
    const sealed = encryptSecret(key, secretAad(userId, provider), this.ring);
    const now = new Date();
    const [row] = await this.db
      .insert(providerKey)
      .values({ userId, provider, ...sealed, last4: last4(key), createdAt: now, updatedAt: now })
      .onConflictDoUpdate({
        target: [providerKey.userId, providerKey.provider],
        set: { ...sealed, last4: last4(key), updatedAt: now, lastUsedAt: null },
      })
      .returning();
    if (!row) throw new Error("Saving the key failed.");
    return toInfo(row);
  }

  async list(userId: string): Promise<StoredKeyInfo[]> {
    const rows = await this.db.select().from(providerKey).where(eq(providerKey.userId, userId));
    return rows.map(toInfo).sort((a, b) => PROVIDER_PRIORITY.indexOf(a.provider) - PROVIDER_PRIORITY.indexOf(b.provider));
  }

  async remove(userId: string, provider: ProviderId): Promise<void> {
    await this.db.delete(providerKey).where(and(eq(providerKey.userId, userId), eq(providerKey.provider, provider)));
    const preferred = await this.getPreferredProvider(userId);
    if (preferred === provider) await this.setPreferredProvider(userId, null);
  }

  /** Decrypts a key for a model call. Trusted runtime code only; never send the result to a client. */
  async reveal(userId: string, provider: ProviderId): Promise<string | null> {
    const [row] = await this.db
      .select()
      .from(providerKey)
      .where(and(eq(providerKey.userId, userId), eq(providerKey.provider, provider)));
    if (!row) return null;
    const key = decryptSecret(row, secretAad(userId, provider), this.ring);
    await this.db
      .update(providerKey)
      .set({ lastUsedAt: new Date() })
      .where(and(eq(providerKey.userId, userId), eq(providerKey.provider, provider)));
    return key;
  }

  async getPreferredProvider(userId: string): Promise<ProviderId | null> {
    const choice = await this.preference(userId);
    return (PROVIDER_IDS as readonly string[]).includes(choice ?? "") ? (choice as ProviderId) : null;
  }

  async prefersLocal(userId: string): Promise<boolean> {
    return (await this.preference(userId)) === LOCAL_CHOICE;
  }

  private async preference(userId: string): Promise<string | null> {
    const [row] = await this.db.select().from(userSettings).where(eq(userSettings.userId, userId));
    return row?.preferredProvider ?? null;
  }

  async setPreferredProvider(userId: string, provider: ProviderId | typeof LOCAL_CHOICE | null): Promise<void> {
    await this.db
      .insert(userSettings)
      .values({ userId, preferredProvider: provider, updatedAt: new Date() })
      .onConflictDoUpdate({ target: userSettings.userId, set: { preferredProvider: provider, updatedAt: new Date() } });
  }

  /** Which provider Clara should use for this user: their preference if they still have that key, else by priority. */
  async activeProvider(userId: string): Promise<ProviderId | null> {
    const [keys, preferred] = await Promise.all([this.list(userId), this.getPreferredProvider(userId)]);
    return chooseProvider(
      keys.map((k) => k.provider),
      preferred,
    );
  }
}

export function chooseProvider(available: readonly ProviderId[], preferred: ProviderId | null): ProviderId | null {
  if (preferred && available.includes(preferred)) return preferred;
  return PROVIDER_PRIORITY.find((p) => available.includes(p)) ?? null;
}

function toInfo(row: typeof providerKey.$inferSelect): StoredKeyInfo {
  return {
    provider: row.provider as ProviderId,
    last4: row.last4,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    lastUsedAt: row.lastUsedAt,
  };
}
