import type { LanguageModel } from "ai";
import { cooldownMs, type LimitError, pickCandidates, worthTryingAnother } from "../../shared/free-limits";

type Model = Extract<Exclude<LanguageModel, string>, { specificationVersion: "v4" }>;
type CallOptions = Parameters<Model["doStream"]>[0];

export interface FallbackCandidate {
  /** Identifies the model and whose key it runs on, so one person's limit never rests another's. */
  key: string;
  model: Model;
}

/** Free per-minute limits clear within a minute; longer waits belong to the person, not the turn. */
const MAX_WAIT_MS = 65_000;
const MAX_ROUNDS = 3;

/** Shared by every model on this instance, so parallel agents learn from each other's refusals. */
const resting = new Map<string, number>();

/**
 * One language model made of several. A call goes to the first model that isn't resting; a model that
 * is over its limit or overloaded rests for as long as its provider asked, and the next one answers.
 * When all of them are resting for a short while, the call waits. A stream that has started is never
 * restarted, so no text or tool call can appear twice.
 */
export function fallbackModel(
  name: string,
  candidates: readonly FallbackCandidate[],
  deps: { now?: () => number; sleep?: (ms: number, signal?: AbortSignal) => Promise<void>; restingUntil?: Map<string, number> } = {},
): Model {
  const [first] = candidates;
  if (!first) throw new Error("A fallback model needs at least one model.");
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? abortableSleep;
  const restingUntil = deps.restingUntil ?? resting;

  async function run<T>(options: CallOptions, call: (model: Model) => PromiseLike<T>): Promise<T> {
    let last: unknown;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const { ready, waitMs } = pickCandidates(candidates, restingUntil, now());
      if (ready.length === 0) {
        if (waitMs > MAX_WAIT_MS) break;
        await sleep(waitMs, options.abortSignal);
        continue;
      }
      for (const candidate of ready) {
        try {
          return await call(candidate.model);
        } catch (error) {
          const limit = error as LimitError;
          if (options.abortSignal?.aborted || !worthTryingAnother(limit.statusCode)) throw error;
          last = error;
          restingUntil.set(candidate.key, now() + cooldownMs(limit, now()));
        }
      }
    }
    throw new FreeLimitError(last);
  }

  return {
    specificationVersion: "v4",
    provider: name,
    modelId: first.model.modelId,
    // Models in the chain accept different URLs, so files are always sent inline.
    supportedUrls: {},
    doGenerate: (options) => run(options, (m) => m.doGenerate(options)),
    doStream: (options) => run(options, (m) => m.doStream(options)),
  };
}

export class FreeLimitError extends Error {
  constructor(cause: unknown) {
    super(
      "Every free model Clara can use is over its limit right now. Daily limits reset overnight. Add a second free key (Gemini or OpenRouter) in Settings, or run a local model.",
      { cause },
    );
    this.name = "FreeLimitError";
  }
}

function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(done, ms);
    function done() {
      signal?.removeEventListener("abort", stop);
      resolve();
    }
    function stop() {
      clearTimeout(timer);
      reject(signal?.reason);
    }
    signal?.addEventListener("abort", stop, { once: true });
  });
}
