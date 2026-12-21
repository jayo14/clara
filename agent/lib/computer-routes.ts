import { type ComputerSession, ComputerSignalSchema, type PersonAction } from "../../shared/computer";
import type { EncryptedSecret } from "../../shared/crypto";
import { type ComputerHookSignal, computerHookToken, personActionAad } from "./computer";

export interface ComputerRouteDeps {
  user(request: Request): Promise<string | null>;
  load(userId: string, sessionId: string): Promise<ComputerSession | null>;
  setDriver(userId: string, sessionId: string, driver: ComputerSession["driver"]): Promise<void>;
  signal(token: string, signal: ComputerHookSignal): Promise<void>;
  /** Encrypts what the person did, for this person and task only. */
  seal(userId: string, sessionId: string, action: PersonAction): Promise<EncryptedSecret>;
}

const json = (status: number, body: unknown) => Response.json(body, { status });

/** Pause, take over, hand back, or do something while driving. Only the task's owner reaches it. */
export async function handleComputer(request: Request, sessionId: string, deps: ComputerRouteDeps): Promise<Response> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return json(415, { error: "Send JSON." });
  const userId = await deps.user(request);
  if (!userId) return json(401, { error: "Sign in first." });
  const parsed = ComputerSignalSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json(400, { error: "Unknown request." });
  const signal = parsed.data;
  const computer = await deps.load(userId, sessionId);
  if (!computer) return json(404, { error: "No computer for this task." });
  if (computer.status !== "active") return json(409, { error: "Clara has finished with the computer." });

  if (signal.type === "act") {
    if (computer.driver !== "user") return json(409, { error: "Take control first." });
    try {
      await deps.signal(computerHookToken(sessionId), { type: "act", sealed: await deps.seal(userId, sessionId, signal.action) });
    } catch {
      return json(409, { error: "Clara is still finishing her last step. Try again in a moment." });
    }
    return json(202, { ok: true });
  }

  await deps.setDriver(userId, sessionId, signal.type === "take" ? "user" : signal.type === "pause" ? "paused" : "clara");
  // Wakes a waiting action. When none waits, the next one reads who is driving from the row.
  await deps.signal(computerHookToken(sessionId), signal).catch(() => undefined);
  return json(200, { ok: true });
}

export function dbComputerDeps(user: ComputerRouteDeps["user"]): ComputerRouteDeps {
  const store = async () => {
    const [{ getDb }, computer] = await Promise.all([import("../../shared/db/client"), import("../../shared/computer")]);
    return { db: await getDb(), computer };
  };
  return {
    user,
    async load(userId, sessionId) {
      const { db, computer } = await store();
      return computer.getComputer(db, userId, sessionId);
    },
    async setDriver(userId, sessionId, driver) {
      const { db, computer } = await store();
      await computer.patchComputer(db, userId, sessionId, { driver, ...(driver === "clara" ? { waitingFor: null } : {}) });
    },
    async signal(token, signal) {
      const { resumeHook } = await import("eve/workflow/api");
      await resumeHook(token, signal);
    },
    async seal(userId, sessionId, action) {
      const { encryptSecret, keyRingFromEnv } = await import("../../shared/crypto");
      return encryptSecret(JSON.stringify(action), personActionAad(userId, sessionId), keyRingFromEnv());
    },
  };
}
