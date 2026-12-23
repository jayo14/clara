import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { describe, expect, it } from "vitest";
import { portableImages, RECENT_PICTURES, withPortableImages } from "../agent/lib/portable-images";

const shot = (id: string) =>
  ({
    role: "tool",
    content: [{ type: "tool-result", toolCallId: id, toolName: "local_screen", output: { type: "content", value: [{ type: "text", text: id }, { type: "file", data: { type: "data", data: "QUJD" }, mediaType: "image/jpeg" }] } }],
  }) as never;

describe("portableImages", () => {
  it("moves a tool's picture into a user message and drops old ones", () => {
    const out = portableImages([1, 2, 3, 4].map((n) => shot(`c${n}`)), { vision: true });
    expect(out.filter((m) => m.role === "user")).toHaveLength(RECENT_PICTURES);
    expect(JSON.stringify(out[0])).toContain("older picture");
  });
  it("counts the pictures eve moved itself, but never drops one the person sent", () => {
    const picture = { type: "file", data: { type: "data", data: "QUJD" }, mediaType: "image/jpeg" };
    const moved = { role: "user", content: [{ type: "text", text: "Files returned by the preceding tool results:" }, picture] } as never;
    const out = portableImages([{ role: "user", content: [picture] } as never, moved, moved, moved, moved], { vision: true });
    expect(out.map((m) => JSON.stringify(m).includes("QUJD"))).toEqual([true, false, true, true, true]);
  });
  it("tells a model that can't see that there was a picture", () => {
    const out = JSON.stringify(portableImages([shot("c1"), { role: "user", content: [{ type: "file", data: { type: "data", data: "QUJD" }, mediaType: "image/png" }] }], { vision: false }));
    expect(out).not.toContain("QUJD");
    expect(out).toContain("can't see pictures");
  });
  it("sends the picture as an image, never as text, to an OpenAI-compatible server", async () => {
    let body = "";
    const fetch = async (_url: unknown, init?: { body?: unknown }) => {
      body = String(init?.body);
      return Response.json({ id: "x", choices: [{ index: 0, message: { role: "assistant", content: "ok" }, finish_reason: "stop" }] });
    };
    const model = withPortableImages(createOpenAICompatible({ name: "t", baseURL: "http://localhost/v1", fetch: fetch as never })("m"), { vision: true });
    await model.doGenerate({ prompt: [shot("c1")] });
    const { messages } = JSON.parse(body) as { messages: { role: string; content: unknown }[] };
    expect(JSON.stringify(messages[0])).not.toContain("QUJD");
    expect(messages[1]).toMatchObject({ role: "user", content: [{ type: "text" }, { type: "image_url", image_url: { url: "data:image/jpeg;base64,QUJD" } }] });
  });
});
