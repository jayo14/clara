import { join } from "node:path";
import { build } from "esbuild";

/** Bundles clara-bridge into one file that runs with Node alone, on any system. */
await build({
  entryPoints: [join(import.meta.dirname, "src/cli.ts")],
  outfile: join(import.meta.dirname, "dist/clara-bridge.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  banner: { js: "#!/usr/bin/env node" },
});
