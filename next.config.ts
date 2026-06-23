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
  // ffmpeg-static exports a binary path computed from its own __dirname; if Next
  // bundles it, that path points next to the bundled route (spawn ENOENT). Keep it
  // external so require() returns the real node_modules/ffmpeg-static/ffmpeg path.
  serverExternalPackages: ["pg", "pg-native", "pg-cloudflare", "ffmpeg-static"],
  experimental: {
    // 口播视频/大图上传可达数十 MB。存在 proxy 中间件（src/proxy.ts）时，Next 会先把请求体
    // 缓冲再交给路由，默认上限 10MB，超出被截断 → /api/upload 报 "Failed to parse body as
    // FormData"。提到 100MB。（16.2.x 旧名 middlewareClientMaxBodySize 已废弃，统一用此键。）
    proxyClientMaxBodySize: "100mb",
  } as NextConfig["experimental"],
};

export default nextConfig;
