import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { patientFetch } from "../agent/lib/patient-fetch";

describe("patientFetch", () => {
  const server = createServer(async (req, res) => {
    if (req.url === "/never") return;
    let body = "";
    for await (const chunk of req) body += chunk;
    res.writeHead(req.url === "/busy" ? 503 : 200, { "content-type": "text/event-stream" });
    res.write(`data: ${req.method} `);
    setTimeout(() => res.end(body), 20);
  });
  let base = "";
  beforeAll(async () => {
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  it("posts and streams the answer", async () => {
    const res = await patientFetch(`${base}/v1`, { method: "POST", headers: { "content-type": "application/json" }, body: '{"é":1}' });
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    expect(await res.text()).toBe('data: POST {"é":1}');
    expect((await patientFetch(`${base}/busy`)).status).toBe(503);
  });
  it("stops when the turn is stopped, and says when nobody answers", async () => {
    await expect(patientFetch(`${base}/never`, { signal: AbortSignal.timeout(50) })).rejects.toMatchObject({ name: "TimeoutError" });
    await expect(patientFetch("http://127.0.0.1:1/")).rejects.toThrow("fetch failed");
  });
});
