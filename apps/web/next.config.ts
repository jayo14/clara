import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";
import { withEve } from "eve/next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      { source: "/settings/connections", destination: "/connections", permanent: false },
      { source: "/settings/github", destination: "/connections/github", permanent: false },
      { source: "/artifacts", destination: "/workspace", permanent: false },
    ];
  },
  experimental: {
    turbopackDetectGlobalVirtualStore: true,
  },
};

// On your own machine Next.js starts the agent and forwards /eve/v1 to it (scripts/clara.mjs). On Vercel
// they are two services behind one address, set up in vercel.ts.
export default process.env.CLARA_EMBED_AGENT === "1" && !process.env.VERCEL
  ? withEve(nextConfig, { eveRoot: fileURLToPath(new URL("../..", import.meta.url)) })
  : nextConfig;
