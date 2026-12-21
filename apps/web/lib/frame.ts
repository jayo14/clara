/**
 * Frames are HTML a model wrote. They are shown in an iframe with an empty sandbox, so nothing in
 * them runs, and this policy keeps them from loading anything from elsewhere.
 */
const POLICY = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:">`;

export const frameDocument = (html: string) => `<!DOCTYPE html><html><head>${POLICY}<meta charset="utf-8"></head><body style="margin:0">${html.replace(/<!doctype[^>]*>/i, "")}</body></html>`;

/** File names for exported frames: readable, safe and without repeats. */
export function frameFiles(names: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    const base =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "frame";
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return `${count > 1 ? `${base}-${count}` : base}.html`;
  });
}
