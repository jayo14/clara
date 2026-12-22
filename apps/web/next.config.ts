import type { NextConfig } from "next";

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

export default nextConfig;
