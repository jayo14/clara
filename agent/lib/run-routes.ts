import { type RunSignal, RunSignalSchema, runHookToken } from "./run-control";

export interface RunRouteDeps {
  /** The signed-in person's id, or null. */
  user(request: Request): Promise<string | null>;
  /** Whether this person owns a batch with that call id in that session. */
  ownsRun(userId: string, sessionId: string, callId: string): Promise<boolean>;
  signal(token: string, signal: RunSignal): Promise<void>;
}

const json = (status: number, body: unknown) => Response.json(body, { status });

export async function handleSignal(request: Request, sessionId: string, callId: string, deps: RunRouteDeps): Promise<Response> {
  // A JSON body can't be sent cross-site without a preflight, which this route never answers.
  if (!request.headers.get("content-type")?.startsWith("application/json")) return json(415, { error: "Send JSON." });
  const userId = await deps.user(request);
  if (!userId) return json(401, { error: "Sign in first." });
  const parsed = RunSignalSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json(400, { error: "Unknown request." });
  if (!(await deps.ownsRun(userId, sessionId, callId))) return json(404, { error: "No such run." });
  try {
    await deps.signal(runHookToken(sessionId, callId), parsed.data);
  } catch {
    return json(409, { error: "This run isn't running any more." });
  }
  return json(202, { ok: true });
}

export function dbRunDeps(): RunRouteDeps {
  return {
    async user(request) {
      const [{ webSessionAuth, agentAuth }, { webUserId }] = await Promise.all([import("./web-auth"), import("./principal")]);
      const principal = await webSessionAuth(agentAuth)(request);
      return webUserId(principal as Parameters<typeof webUserId>[0]) ?? null;
    },
    async ownsRun(userId, sessionId, callId) {
      const [{ getDb }, { runsForSession }] = await Promise.all([import("../../shared/db/client"), import("../../shared/tasks")]);
      return (await runsForSession(await getDb(), userId, sessionId)).some((r) => r.callId === callId);
    },
    async signal(token, signal) {
      const { resumeHook } = await import("eve/workflow/api");
      await resumeHook(token, signal);
    },
  };
}
