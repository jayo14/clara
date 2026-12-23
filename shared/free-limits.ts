/**
 * Reading "you're over the free limit" answers, so Clara can move to another model or wait the right
 * amount of time instead of failing the turn. Pure: no I/O and no clock of its own.
 */

export interface LimitError {
  statusCode?: number | undefined;
  responseHeaders?: Record<string, string> | undefined;
  responseBody?: string | undefined;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Statuses where another model may well answer: gone, over its limit, or overloaded. */
export function worthTryingAnother(statusCode: number | undefined): boolean {
  return statusCode === 404 || statusCode === 429 || statusCode === 500 || statusCode === 502 || statusCode === 503 || statusCode === 529;
}

/** How long to leave a model alone after it refused, from what the provider said. */
export function cooldownMs(error: LimitError, now: number): number {
  const body = error.responseBody ?? "";
  if (error.statusCode === 404) return 24 * HOUR;
  if (error.statusCode !== 429) return 20_000;
  // Gemini names the quota that ran out; a daily one resets at midnight Pacific, so look again hourly.
  if (/PerDay/i.test(body) || /per-day/i.test(body)) return HOUR;
  const seconds = Number(/"retryDelay"\s*:\s*"([\d.]+)s"/.exec(body)?.[1] ?? error.responseHeaders?.["retry-after"]);
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds * 1_000 + 500, HOUR);
  // OpenRouter gives the reset time in milliseconds since 1970.
  const reset = Number(error.responseHeaders?.["x-ratelimit-reset"]);
  if (Number.isFinite(reset) && reset > now) return Math.min(reset - now + 500, HOUR);
  return MINUTE;
}

export interface Candidate {
  key: string;
}

/** Models to try now, in order, and the shortest wait if every one of them is resting. */
export function pickCandidates<T extends Candidate>(
  candidates: readonly T[],
  restingUntil: ReadonlyMap<string, number>,
  now: number,
): { ready: T[]; waitMs: number } {
  const until = (c: T) => restingUntil.get(c.key) ?? 0;
  const ready = candidates.filter((c) => until(c) <= now);
  return { ready, waitMs: ready.length > 0 ? 0 : Math.min(...candidates.map((c) => until(c) - now)) };
}
