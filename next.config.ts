import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  // node-postgres (`pg`) uses dynamic requires + optional native deps; Turbopack
  // otherwise externalizes it under a hashed name that ERR_MODULE_NOT_FOUNDs at
  // runtime. Keep it (and its peers) external so they're required from
  // node_modules normally on the server.
  serverExternalPackages: ["pg", "pg-native", "pg-cloudflare"],
};

export default nextConfig;
