import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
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
  webpack: (config, { webpack: wp }) => {
    // Strip `node:` URI prefix so fallback rules can handle the module
    // (pgpass, split2 etc. use `require('node:stream')` which webpack 5
    // can't resolve without either a plugin or native Node target).
    config.plugins.push(
      new wp.NormalModuleReplacementPlugin(/^node:/, (r: { request: string }) => {
        r.request = r.request.replace(/^node:/, "");
      })
    );
    // Stub out Node.js built-ins — safe for both compilations:
    //   server  → pg is in serverExternalPackages so none of these are reached
    //   client  → pg gets bundled but its Node deps return empty modules
    config.resolve.fallback = {
      ...(config.resolve.fallback ?? {}),
      fs: false, net: false, tls: false, dns: false,
      crypto: false, stream: false, string_decoder: false,
      path: false, os: false, util: false, events: false,
      child_process: false,
    };
    return config;
  },
  experimental: {
    // 口播视频/大图上传可达数十 MB。存在 proxy 中间件（src/proxy.ts）时，Next 会先把请求体
    // 缓冲再交给路由，默认上限 10MB，超出被截断 → /api/upload 报 "Failed to parse body as
    // FormData"。提到 250MB。（16.2.x 旧名 middlewareClientMaxBodySize 已废弃，统一用此键。）
    proxyClientMaxBodySize: "250mb",
  } as NextConfig["experimental"],

  // 宸域GEO 迁到独立子域 geoveris.szyqai.com：
  // ① geoveris.szyqai.com 的根路径直接展示原 /chenyu-geo.html 静态页。用 beforeFiles
  //    rewrite —— 它先于 `/` 页面路由(Home/<EnterpriseHome/>)命中，所以 geoveris 不会落到
  //    AIVO 产品页，而是渲染 GEO 页（URL 仍是 geoveris.szyqai.com/，内部改写，不跳转）。
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: "/",
          has: [{ type: "host", value: "geoveris.szyqai.com" }],
          destination: "/chenyu-geo.html",
        },
      ],
    };
  },
  // ② 旧地址 /chenyu-geo.html → geoveris.szyqai.com（保留旧链接/书签）。用临时跳转(307)
  //    而非永久(301)：geoveris 证书/内容刚上线、仍在收尾，临时跳转不会被浏览器长期缓存，
  //    稳定后可改 permanent:true 以利 SEO。
  async redirects() {
    return [
      {
        source: "/chenyu-geo.html",
        destination: "https://geoveris.szyqai.com",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
