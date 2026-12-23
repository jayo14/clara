import { defineConfig } from "vitest/config";

/** Many tests start a real Postgres or git, which takes longer than the default on a busy or slow computer. */
export default defineConfig({ test: { testTimeout: 30_000, hookTimeout: 30_000 } });
