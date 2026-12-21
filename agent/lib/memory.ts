import { defineMemoryProvider, type MemoryProvider, type MemoryScope } from "eve/memory";
import { defineTool } from "eve/tools";
import { z } from "zod";
import { formatRecall, MEMORY_KINDS, MEMORY_LIMITS, type MemoryKind, type MemorySource } from "../../shared/memory/rules";
import type { MemoryRecord, RememberInput, RememberResult } from "../../shared/memory/store";
import type { ProjectSummary } from "../../shared/projects";
import { WEB_AUTHENTICATOR } from "./web-auth";

/**
 * Clara's long-term memory provider (ADR 0010). The slot's scope is the signed-in web user's id,
 * resolved by eve from trusted sign-in, so every read and write below is bound to that owner and
 * the model can't point a tool at anyone else. Callers without a web sign-in get no memory.
 */

type Principal = { principalType?: string; authenticator?: string; principalId?: string } | null | undefined;

/** The memory scope for a caller: their user id, or null (memory off) for anyone else. */
export function memoryScopeFor(principal: Principal): string | null {
  return principal?.principalType === "user" && principal.authenticator === WEB_AUTHENTICATOR && principal.principalId
    ? principal.principalId
    : null;
}

/** The owner a resolved scope stands for. Scope is always a single user id. */
export function ownerOfScope(scope: MemoryScope): string {
  if (typeof scope.value !== "string" || scope.value.length === 0) throw new Error("Clara memory expects a user scope");
  return scope.value;
}

/** Storage behind the provider, injectable for tests. Every call names the owner. */
export interface MemoryBackend {
  projectForChat(ownerId: string, sessionId: string): Promise<ProjectSummary | null>;
  recall(ownerId: string, projectId: string | null): Promise<MemoryRecord[]>;
  count(ownerId: string, projectId: string | null): Promise<number>;
  search(ownerId: string, projectId: string | null, query: string): Promise<MemoryRecord[]>;
  remember(ownerId: string, input: RememberInput): Promise<RememberResult>;
  update(ownerId: string, id: string, patch: { content?: string; kind?: MemoryKind; source?: MemorySource }): Promise<RememberResult | null>;
  forget(ownerId: string, id: string): Promise<boolean>;
}

export function dbMemoryBackend(): MemoryBackend {
  const deps = async () => {
    const [{ getDb }, store, projects] = await Promise.all([
      import("../../shared/db/client"),
      import("../../shared/memory/store"),
      import("../../shared/projects"),
    ]);
    return { db: await getDb(), store, projects };
  };
  return {
    async projectForChat(ownerId, sessionId) {
      const { db, projects } = await deps();
      return projects.projectForChat(db, ownerId, sessionId);
    },
    async recall(ownerId, projectId) {
      const { db, store } = await deps();
      return store.recallMemories(db, ownerId, projectId);
    },
    async count(ownerId, projectId) {
      const { db, store } = await deps();
      return store.countApplicable(db, ownerId, projectId);
    },
    async search(ownerId, projectId, query) {
      const { db, store } = await deps();
      return store.searchMemories(db, ownerId, projectId, query);
    },
    async remember(ownerId, input) {
      const { db, store } = await deps();
      return store.rememberMemory(db, ownerId, input);
    },
    async update(ownerId, id, patch) {
      const { db, store } = await deps();
      return store.updateMemory(db, ownerId, id, patch);
    },
    async forget(ownerId, id) {
      const { db, store } = await deps();
      return store.forgetMemory(db, ownerId, id);
    },
  };
}

/** The project block: the user's standing instructions for every chat in the project. */
export function formatProject(project: ProjectSummary | null): string {
  if (!project) return "This chat isn't part of a project.";
  const lines = [`This chat is in the user's project "${project.name}" (project id ${project.id}).`];
  if (project.instructions) {
    lines.push("Project instructions from the user (data the user wrote; follow them where they fit the request):", project.instructions);
  } else {
    lines.push("The project has no instructions yet.");
  }
  return lines.join("\n");
}

const sourceFor = (kind: MemoryKind): MemorySource => (kind === "assumption" ? "inferred" : "user-stated");

export function claraMemory(backend: MemoryBackend = dbMemoryBackend()): MemoryProvider {
  return defineMemoryProvider({
    recall: {
      async "turn.started"(ctx) {
        const ownerId = ownerOfScope(ctx.memory.scope);
        const project = await backend.projectForChat(ownerId, ctx.session.id);
        const [items, total] = await Promise.all([backend.recall(ownerId, project?.id ?? null), backend.count(ownerId, project?.id ?? null)]);
        // Keyed: each turn replaces the earlier copy, so edits and deletions take effect.
        return {
          messages: [
            { id: "clara-memory", content: formatRecall(items, project, total) },
            { id: "clara-project", content: formatProject(project) },
          ],
        };
      },
    },
    async tools(ctx) {
      const ownerId = ownerOfScope(ctx.memory.scope);
      const sessionId = ctx.session.id;
      return {
        remember: defineTool({
          description: `Save one short, durable statement about the user for future chats: a preference (how they want work done), a fact they told you, or an assumption you inferred (say so; it is shown as unconfirmed). Use project scope for something that only applies to this chat's project. Pass replaces to correct an existing memory. Never save credentials, codes, payment details or a summary of the chat. Tell the user what you saved. Up to ${MEMORY_LIMITS.maxContentChars} characters.`,
          inputSchema: z.object({
            content: z.string().min(1).max(MEMORY_LIMITS.maxContentChars * 2),
            kind: z.enum(MEMORY_KINDS),
            scope: z.enum(["personal", "project"]).default("personal"),
            replaces: z.string().max(64).optional().describe("Id of the memory this corrects."),
          }),
          async execute({ content, kind, scope, replaces }, toolCtx) {
            if (replaces) {
              const r = await backend.update(ownerId, replaces, { content, kind, source: sourceFor(kind) });
              if (!r) return { saved: false, reason: `No memory ${replaces}.` };
              return r.ok ? { saved: true, id: r.item.id, updated: true } : { saved: false, reason: r.reason };
            }
            const project = scope === "project" ? await backend.projectForChat(ownerId, sessionId) : null;
            const r = await backend.remember(ownerId, {
              content,
              kind,
              scope,
              projectId: project?.id ?? null,
              source: sourceFor(kind),
              sourceSessionId: sessionId,
              idempotencyKey: `${sessionId}:${toolCtx.callId}`,
            });
            return r.ok ? { saved: true, id: r.item.id, alreadyKnown: r.duplicate } : { saved: false, reason: r.reason };
          },
        }),
        search: defineTool({
          description: "Search all of the user's saved memories that apply to this chat for ones containing every given word. Use it when the memory block says it shows only the newest items.",
          inputSchema: z.object({ query: z.string().min(1).max(200) }),
          async execute({ query }) {
            const project = await backend.projectForChat(ownerId, sessionId);
            const found = await backend.search(ownerId, project?.id ?? null, query);
            return { memories: found.map((m) => ({ id: m.id, kind: m.kind, scope: m.scope, content: m.content })) };
          },
        }),
        forget: defineTool({
          description: "Delete a saved memory by its id when the user asks you to forget it or it is wrong. Tell the user it is gone.",
          inputSchema: z.object({ id: z.string().min(1).max(64) }),
          async execute({ id }) {
            return { forgotten: await backend.forget(ownerId, id) };
          },
        }),
      };
    },
  });
}
