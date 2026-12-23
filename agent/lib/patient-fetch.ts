import { request as http } from "node:http";
import { request as https } from "node:https";
import { Readable } from "node:stream";

/**
 * fetch for a model on the person's own machine. Node's fetch gives up when an answer hasn't begun
 * within five minutes, and a computer without a GPU can take longer than that to read a long prompt.
 * This one waits until the server answers, closes the connection, or the turn is stopped.
 */
export const patientFetch: typeof fetch = (input, init) =>
  new Promise((resolve, reject) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const signal = init?.signal ?? undefined;
    const call = (url.protocol === "https:" ? https : http)(url, { method: init?.method ?? "GET", headers: Object.fromEntries(new Headers(init?.headers)), signal }, (answer) => {
      const headers = new Headers();
      for (const [name, value] of Object.entries(answer.headers)) if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
      const status = answer.statusCode ?? 502;
      const empty = status === 204 || status === 304;
      if (empty) answer.resume();
      resolve(new Response(empty ? null : (Readable.toWeb(answer) as ReadableStream<Uint8Array>), { status, statusText: answer.statusMessage, headers }));
    });
    call.on("error", (error) => {
      // The AI SDK recognises a server that can't be reached by this shape, and says so.
      reject(signal?.aborted ? signal.reason : Object.assign(new TypeError("fetch failed"), { cause: error }));
    });
    const body = init?.body;
    if (body !== undefined && body !== null && typeof body !== "string") reject(new TypeError("Only text bodies are supported."));
    call.end(body ?? undefined);
  });
